export type Failure = 'timeout' | 'network' | 'authentication' | 'permission' | 'rate_limit'
  | 'invalid_response' | 'unavailable' | 'http';

type Service = 'github' | 'pages';

export interface RequestReport {
  service: Service;
  endpoint: string;
  method: string;
  attempt: number;
  durationMs: number;
  status?: number;
  error?: Failure;
  retryAt?: number;
}

export type ReportRequest = (report: RequestReport) => void;

export class RequestFailure extends Error {
  readonly kind: Failure;
  readonly status?: number;
  readonly retryAt?: number;

  constructor(kind: Failure, status?: number, retryAt?: number) {
    super(kind);
    this.kind = kind;
    this.status = status;
    this.retryAt = retryAt;
  }
}

interface RequestOptions {
  service: Service;
  timeout: number;
  fetcher: typeof fetch;
  report?: ReportRequest;
  init?: RequestInit;
}

function retryAfter(headers: Headers, now: number): number | undefined {
  const value = headers.get('retry-after');
  if (!value) return undefined;
  const at = /^\d+$/.test(value) ? now + Number(value) * 1_000 : Date.parse(value);
  return Number.isFinite(at) ? Math.max(now, at) : undefined;
}

async function httpFailure(response: Response, service: Service): Promise<RequestFailure> {
  const { status, headers } = response;
  const now = Date.now();
  const retryAt = retryAfter(headers, now);
  const limited = service === 'github' && headers.get('x-ratelimit-remaining') === '0';
  const secondaryLimit = service === 'github' && status === 403 && !limited && retryAt === undefined
    && /rate limit|abuse detection/i.test(await response.text());
  if (status === 429 || (status === 403 && (limited || secondaryLimit || retryAt !== undefined))) {
    const reset = limited ? Number(headers.get('x-ratelimit-reset')) * 1_000 : 0;
    return new RequestFailure('rate_limit', status, Math.max(retryAt ?? 0, reset > now ? reset : 0)
      || now + 60_000);
  }
  if (status === 401) return new RequestFailure('authentication', status);
  if (status === 403) return new RequestFailure('permission', status);
  if (status === 408) return new RequestFailure('timeout', status, retryAt);
  if (status >= 500) return new RequestFailure('unavailable', status, retryAt);
  return new RequestFailure('http', status);
}

export async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    throw new RequestFailure('invalid_response', response.status);
  }
}

export async function request<T>(url: string, options: RequestOptions, decode: (response: Response) => Promise<T>): Promise<T> {
  const { service, timeout, fetcher, report, init } = options;
  const method = init?.method ?? 'GET';
  const maxAttempts = method === 'GET' ? 3 : 1;
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    const signal = AbortSignal.timeout(timeout);
    let status: number | undefined;
    let failure: RequestFailure | undefined;
    try {
      // O modo manual funciona no runtime do Worker e nunca encaminha o token a outro destino.
      const response = await fetcher(url, { ...init, method, redirect: 'manual', signal });
      status = response.status;
      if (!response.ok) throw await httpFailure(response, service);
      return await decode(response);
    } catch (error) {
      failure = error instanceof RequestFailure ? error
        : new RequestFailure(signal.aborted || (error instanceof Error && error.name === 'TimeoutError')
          ? 'timeout' : 'network', status);
    } finally {
      const durationMs = Math.max(signal.aborted ? timeout : 0, Date.now() - started);
      report?.({ service, endpoint: url, method, attempt, durationMs,
        ...(status !== undefined && { status }),
        ...(failure && { error: failure.kind }),
        ...(failure?.retryAt !== undefined && { retryAt: failure.retryAt }) });
    }
    const delay = Math.max(250 * 4 ** (attempt - 1), (failure.retryAt ?? 0) - Date.now());
    // Adia esperas longas para o próximo cron. O monitor persiste o prazo informado pelo servidor.
    if (attempt >= maxAttempts || delay > 10_000
      || !['timeout', 'network', 'rate_limit', 'unavailable'].includes(failure.kind)) throw failure;
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}
