import { github } from './github.ts';
import { RequestFailure, type ReportRequest } from './http.ts';
import { checkSlot, decideRecovery, runTitle, type Ledger, type Run } from './monitor.ts';
import { readPublished } from './programming.ts';
import { latestSlot, retryInterval, type Slot } from './schedule.ts';

interface DurableState {
  storage: {
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
  };
}

interface Env {
  GITHUB_ACTIONS_TOKEN: string;
  ALERT_WEBHOOK_URL?: string;
  WATCHDOG: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
}

function record(event: string, slot: string, fields: Record<string, string | number | undefined> = {}) {
  const line = JSON.stringify({ event, slot, ...fields });
  if (event === 'watchdog_alert' || event === 'monitor_error') console.error(line);
  else console.log(line);
}

export class Watchdog {
  private running = false;
  private readonly state: DurableState;
  private readonly env: Env;

  constructor(state: DurableState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const scheduledTime = Number(new URL(request.url).searchParams.get('time'));
    if (request.method !== 'POST' || !Number.isSafeInteger(scheduledTime) || scheduledTime <= 0) {
      return new Response(null, { status: 400 });
    }
    // Uma instância do objeto processa uma checagem por vez. O tick e as reservas sobrevivem ao reinício.
    if (this.running) return new Response(null, { status: 204 });
    this.running = true;
    try {
      const slot = checkSlot(Date.now());
      const last = await this.state.storage.get<Ledger>('ledger');
      if (last?.lastTick && last.lastTick >= scheduledTime) return new Response(null, { status: 204 });
      const ledger: Ledger = last?.slot === slot.id ? last
        : { slot: slot.id, attempts: [], retryAt: last?.retryAt };
      ledger.lastTick = scheduledTime;
      await this.save(ledger);
      await this.run(slot, ledger);
      return new Response(null, { status: 204 });
    } finally {
      this.running = false;
    }
  }

  private save(ledger: Ledger) {
    return this.state.storage.put('ledger', ledger);
  }

  private async run(slot: Slot, ledger: Ledger) {
    if (ledger.retryAt && ledger.retryAt > Date.now()) {
      record('monitor_decision', slot.id, { action: 'wait', reason: 'retry_after', retryAt: ledger.retryAt });
      return;
    }
    delete ledger.retryAt;
    const report: ReportRequest = entry => {
      record('watchdog_http', slot.id, { ...entry });
      if (entry.retryAt && entry.retryAt > (ledger.retryAt ?? 0)) ledger.retryAt = entry.retryAt;
    };
    try {
      await this.check(slot, ledger, report);
      if (ledger.errors) ledger.notified = false;
      ledger.errors = 0;
    } catch (error) {
      ledger.errors = (ledger.errors ?? 0) + 1;
      record('monitor_error', slot.id, {
        reason: error instanceof RequestFailure ? error.kind : 'internal',
        status: error instanceof RequestFailure ? error.status : undefined,
        consecutive: ledger.errors,
      });
      if (ledger.errors >= 3) await this.alert(ledger, 'monitor_unavailable');
    } finally {
      await this.save(ledger);
    }
  }

  private reconcile(ledger: Ledger, runs: Run[], now: number) {
    for (const [index, attempt] of ledger.attempts.entries()) {
      if (attempt.runId || attempt.state === 'rejected' || attempt.state === 'not_found') continue;
      const run = runs.find(run => run.title === runTitle(ledger.slot, index + 1));
      if (run) {
        attempt.runId = run.id;
        attempt.state = 'accepted';
        record('recovery_reconciled', ledger.slot, { attempt: index + 1, runId: run.id });
      } else if (now - attempt.time >= retryInterval) {
        attempt.state = 'not_found';
        record('recovery_not_found', ledger.slot, { attempt: index + 1 });
      }
    }
  }

  private async check(slot: Slot, ledger: Ledger, report: ReportRequest) {
    if (!this.env.GITHUB_ACTIONS_TOKEN) throw new RequestFailure('authentication');
    const client = github(this.env.GITHUB_ACTIONS_TOKEN, fetch, report);
    const [published, history] = await Promise.allSettled([readPublished(fetch, report), client.history(slot.time)]);
    if (history.status === 'rejected') throw history.reason;
    const { runs, needsActiveCheck } = history.value;
    record('github_history_verified', slot.id, { runs: runs.length });
    const now = Date.now();
    this.reconcile(ledger, runs, now);
    if (published.status === 'rejected') throw published.reason;
    const data = published.value;
    record('published_programming_verified', slot.id, {
      attemptedAt: data.attemptedAt, ingressoAt: data.ingressoAt, veloxAt: data.veloxAt,
    });
    const decision = decideRecovery(slot, now, data, runs, ledger);
    if (decision.action === 'dispatch' && needsActiveCheck && await client.hasActiveRun()) {
      record('monitor_decision', slot.id, { action: 'wait', reason: 'workflow_in_progress' });
      return;
    }
    if (decision.action === 'dispatch' && latestSlot(Date.now()).time > slot.time) {
      record('monitor_decision', slot.id, { action: 'wait', reason: 'next_schedule_grace' });
      return;
    }
    record('monitor_decision', slot.id, { ...decision });
    if (decision.action === 'dispatch') {
      const time = Date.now();
      while (ledger.attempts.length < decision.attempt) ledger.attempts.push({ time });
      const reservation = ledger.attempts[decision.attempt - 1];
      reservation.state = 'uncertain';
      // A reserva precisa estar gravada antes do POST. O mesmo índice nunca é reenviado.
      await this.save(ledger);
      try {
        reservation.runId = await client.dispatch(slot.id, decision.attempt);
        reservation.state = 'accepted';
      } catch (error) {
        if (error instanceof RequestFailure && ['authentication', 'permission', 'http', 'rate_limit'].includes(error.kind)) {
          reservation.state = 'rejected';
        }
        record('recovery_request_failed', slot.id, { attempt: decision.attempt, state: reservation.state });
        throw error;
      }
      record('recovery_dispatched', slot.id, { attempt: decision.attempt, reason: decision.reason,
        runId: reservation.runId ?? 'pending' });
    } else if (decision.action === 'exhausted') {
      await this.alert(ledger, decision.reason, decision.attempts);
    } else if (decision.action === 'healthy') {
      record('collection_verified', slot.id, { attempts: ledger.attempts.length });
    } else if (decision.reason === 'workflow_in_progress'
      && now - slot.time >= 2 * 3_600_000 && runs.some(run => run.status !== 'completed' && run.created <= slot.time + 3_600_000)) {
      await this.alert(ledger, 'workflow_stalled');
    }
  }

  private async alert(ledger: Ledger, reason: string, attempts = ledger.attempts.length): Promise<void> {
    if (ledger.notified) return;
    record('watchdog_alert', ledger.slot, { attempts, reason });
    if (this.env.ALERT_WEBHOOK_URL) {
      try {
        const url = new URL(this.env.ALERT_WEBHOOK_URL);
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Webhook inválido');
        const response = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'manual',
          body: JSON.stringify({ text: 'Recine: falha no horário ' + ledger.slot + ' (' + reason + '). '
            + attempts + ' tentativa(s). https://github.com/lucasccesar/recine/actions/workflows/pages.yml' }),
          signal: AbortSignal.timeout(4_000),
        });
        if (!response.ok) throw new Error('Webhook indisponível');
      } catch {
        record('notification_failed', ledger.slot);
        return;
      }
    }
    ledger.notified = true;
  }
}

export default {
  fetch(): Response {
    return new Response(null, { status: 404 });
  },

  async scheduled(controller: { scheduledTime: number }, env: Env): Promise<void> {
    const object = env.WATCHDOG.get(env.WATCHDOG.idFromName('recine-watchdog'));
    const response = await object.fetch(new Request('https://watchdog.internal/?time=' + controller.scheduledTime, { method: 'POST' }));
    if (!response.ok) throw new Error('Falha ao executar o monitor interno');
  },
};
