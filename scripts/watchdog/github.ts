import type { Run } from './monitor.ts';

const endpoint = 'https://api.github.com/repos/lucasccesar/recine/actions/workflows/pages.yml';
const activeStatuses = ['queued', 'in_progress', 'requested', 'waiting', 'pending'];
const baseQuery = '?branch=main&per_page=12';

interface ApiRun {
  id: number;
  event: string;
  status: string;
  conclusion: string | null;
  display_title: string;
  created_at: string;
  updated_at: string;
}

export function github(token: string, fetcher = fetch) {
  const headers = {
    Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token,
    'X-GitHub-Api-Version': '2026-03-10', 'User-Agent': 'recine-watchdog',
  };
  async function request(path: string, body?: Record<string, unknown>) {
    const options: RequestInit = { headers, redirect: 'error', signal: AbortSignal.timeout(4_000) };
    if (body) {
      options.method = 'POST';
      options.headers = { ...headers, 'Content-Type': 'application/json' };
      options.body = JSON.stringify(body);
    }
    const response = await fetcher(endpoint + path, options);
    if (!response.ok) throw new Error('GitHub Actions: HTTP ' + response.status);
    return response;
  }

  async function list(query: string): Promise<Run[]> {
    const body = await (await request('/runs' + query)).json() as { workflow_runs?: ApiRun[] };
    if (!Array.isArray(body.workflow_runs) || body.workflow_runs.some(run => !run || !Number.isSafeInteger(run.id)
      || typeof run.status !== 'string' || !Number.isFinite(Date.parse(run.created_at))
      || !Number.isFinite(Date.parse(run.updated_at)))) throw new Error('Histórico do GitHub inválido');
    return body.workflow_runs.map(run => ({
      id: run.id, event: run.event, status: run.status, conclusion: run.conclusion,
      title: run.display_title, created: Date.parse(run.created_at), updated: Date.parse(run.updated_at),
    }));
  }
  return {
    runs: () => list(baseQuery),
    async hasActiveRun(): Promise<boolean> {
      // A fila pode conter uma execução anterior às doze exibidas no histórico recente.
      const active = await Promise.all(activeStatuses.map(status => list('?branch=main&per_page=1&status=' + status)));
      return active.some(runs => runs.length > 0);
    },
    async dispatch(slot: string, attempt: number): Promise<number | undefined> {
      const response = await request('/dispatches', { ref: 'main', inputs: {
        coletar: 'true', horario: slot, tentativa: String(attempt),
      } });
      if (response.status === 204) return;
      const body = await response.json() as { workflow_run_id?: number };
      return body.workflow_run_id;
    },
  };
}
