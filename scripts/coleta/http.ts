import type { ScheduleSource } from '../../src/app/core/models/schedule.ts';

export const veloxIntervalMs = 1_500;
const temporary = new Set([408, 425, 429, 500, 502, 503, 504]);

type Fetch = typeof globalThis.fetch;

export class HttpStatusError extends Error {
  readonly status: number;

  constructor(status: number) {
    super('HTTP ' + status);
    this.status = status;
  }
}

function retryDelay(header: string | null): number {
  if (!header) return 500;
  const delay = /^\d+$/.test(header) ? Number(header) * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : 500;
}

export function createHttp(fetch: Fetch = globalThis.fetch, pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))) {
  const counts = { ingresso: { programming: 0 }, velox: { programming: 0 } };

  async function request(url: string, source: ScheduleSource, accept: string) {
    let retryWait = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const interval = source === 'velox' && counts.velox.programming > 0 ? veloxIntervalMs : 0;
      const wait = Math.max(interval, retryWait);
      if (wait) await pause(wait);
      counts[source].programming++;
      let result: { status: number; headers: Headers; body: string };
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(15_000), redirect: 'manual', credentials: 'omit',
          headers: { accept, 'user-agent': 'Recine' },
        });
        if (response.ok) return { status: response.status, headers: response.headers, body: await response.text() };
        result = { status: response.status, headers: response.headers, body: '' };
        await response.body?.cancel().catch(() => {});
      } catch (error) {
        if (attempt === 1) throw new Error('Falha de rede ou timeout', { cause: error });
        retryWait = 500;
        continue;
      }
      retryWait = retryDelay(result.headers.get('retry-after'));
      if (attempt === 1 || !temporary.has(result.status) || retryWait > 5_000
        || (source === 'velox' && result.status === 429)) {
        throw new HttpStatusError(result.status);
      }
    }
    throw new Error('Tentativas esgotadas');
  }

  async function programming(url: string, source: ScheduleSource) {
    const accept = source === 'ingresso' ? 'application/json' : 'text/html';
    const response = await request(url, source, accept);
    if (response.status !== 200 || response.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== accept) {
      throw new Error('Tipo de resposta inválido: esperado ' + accept + ', HTTP ' + response.status);
    }
    return response;
  }

  return { counts, programming };
}
