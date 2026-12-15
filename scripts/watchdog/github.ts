import { readJson, request, RequestFailure, type ReportRequest } from './http.ts';
import type { Run } from './monitor.ts';

const endpoint = 'https://api.github.com/repos/lucasccesar/recine/actions/workflows/pages.yml';
const activeStatuses = ['queued', 'in_progress', 'requested', 'waiting', 'pending'];
const pageSize = 50;

interface ApiRun {
  id: number;
  event: string;
  status: string;
  conclusion: string | null;
  display_title: string;
  created_at: string;
  updated_at: string;
}

const isRun = (run: ApiRun) => !!run && Number.isSafeInteger(run.id) && typeof run.status === 'string'
  && typeof run.event === 'string' && typeof run.display_title === 'string'
  && Number.isFinite(Date.parse(run.created_at)) && Number.isFinite(Date.parse(run.updated_at));

export function github(token: string, fetcher = fetch, report?: ReportRequest) {
  const headers = {
    Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': '2026-03-10', 'User-Agent': 'recine-watchdog',
  };
  const options = { service: 'github' as const, timeout: 20_000, fetcher, report };

  function list(params: Record<string, string>) {
    const query = new URLSearchParams({ branch: 'main', per_page: String(pageSize), ...params });
    return request(endpoint + '/runs?' + query, { ...options, init: { headers } }, async response => {
      const body = await readJson(response) as { workflow_runs?: ApiRun[] } | null;
      if (!Array.isArray(body?.workflow_runs) || body.workflow_runs.some(run => !isRun(run))) {
        throw new RequestFailure('invalid_response', response.status);
      }
      const runs: Run[] = body.workflow_runs.map(run => ({
        id: run.id, event: run.event, status: run.status, conclusion: run.conclusion,
        title: run.display_title, created: Date.parse(run.created_at), updated: Date.parse(run.updated_at),
      }));
      return { runs, more: /rel="next"/.test(response.headers.get('link') ?? '') };
    });
  }

  return {
    async history(since: number) {
      const first = await list({});
      if (!first.more || first.runs.some(run => run.created < since)) {
        return { runs: first.runs, needsActiveCheck: first.more };
      }
      // O histórico recente pode ocupar várias páginas. Restrinja o restante ao horário monitorado.
      const runs = new Map(first.runs.map(run => [run.id, run]));
      const created = '>=' + new Date(since).toISOString();
      for (let page = 1; ; page++) {
        const next = await list({ created, page: String(page) });
        for (const run of next.runs) runs.set(run.id, run);
        if (!next.more) return { runs: [...runs.values()], needsActiveCheck: true };
      }
    },
    async hasActiveRun(): Promise<boolean> {
      const active = await Promise.allSettled(activeStatuses.map(status => list({ per_page: '1', status })));
      if (active.some(result => result.status === 'fulfilled' && result.value.runs.length > 0)) return true;
      for (const result of active) {
        if (result.status === 'rejected') throw result.reason;
      }
      return false;
    },
    dispatch(slot: string, attempt: number) {
      return request(endpoint + '/dispatches', { ...options, init: {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ref: 'main', inputs: {
          coletar: 'true', horario: slot, tentativa: String(attempt),
        } }),
      } }, async response => {
        if (response.status === 204) return;
        const body = await readJson(response) as { workflow_run_id?: number } | null;
        if (!body?.workflow_run_id || !Number.isSafeInteger(body.workflow_run_id)) {
          throw new RequestFailure('invalid_response', response.status);
        }
        return body.workflow_run_id;
      });
    },
  };
}
