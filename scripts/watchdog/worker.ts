import { github } from './github.ts';
import { checkSlot, decideRecovery, runTitle, type Ledger } from './monitor.ts';
import { readPublished } from './programming.ts';

interface DurableState {
  storage: {
    get<T>(key: string): Promise<T | undefined>;
    put<T>(key: string, value: T): Promise<void>;
  };
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}

interface Env {
  GITHUB_ACTIONS_TOKEN: string;
  ALERT_WEBHOOK_URL?: string;
  WATCHDOG: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(request: Request): Promise<Response> };
  };
}

function record(event: string, slot: string, fields: Record<string, string | number> = {}) {
  const line = JSON.stringify({ event, slot, ...fields });
  if (event === 'watchdog_alert' || event === 'monitor_error') console.error(line);
  else console.log(line);
}

export class Watchdog {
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
    const now = Date.now();
    const slot = checkSlot(now);
    // Se um disparo duplicado chegar, a reserva e a chamada externa são serializadas.
    await this.state.blockConcurrencyWhile(async () => {
      const last = await this.state.storage.get<Ledger>('ledger');
      if (last?.lastTick && last.lastTick >= scheduledTime) return;
      const ledger: Ledger = last?.slot === slot.id ? last : { slot: slot.id, attempts: [] };
      ledger.lastTick = scheduledTime;
      await this.save(ledger);
      try {
        await this.check(ledger, now);
      } catch (error) {
        ledger.errors = (ledger.errors ?? 0) + 1;
        // A mensagem vem apenas de erros controlados. Respostas e segredos jamais entram no log.
        const message = error instanceof Error && /^(GitHub Actions: HTTP \d{3}|Histórico do GitHub inválido|Token do GitHub ausente)$/.test(error.message)
          ? error.message : 'Falha de rede ou do monitor';
        record('monitor_error', slot.id, { reason: message, consecutive: ledger.errors });
        await this.save(ledger);
        if (ledger.errors >= 3) await this.alert(ledger, 'monitor_unavailable');
      }
    });
    return new Response(null, { status: 204 });
  }

  private save(ledger: Ledger) {
    return this.state.storage.put('ledger', ledger);
  }

  private async check(ledger: Ledger, now: number) {
    if (!this.env.GITHUB_ACTIONS_TOKEN) throw new Error('Token do GitHub ausente');
    const slot = checkSlot(now);
    const client = github(this.env.GITHUB_ACTIONS_TOKEN);
    const [published, runs] = await Promise.all([readPublished().catch(() => undefined), client.runs()]);
    const decision = decideRecovery(slot, now, published, runs, ledger);
    if (decision.action === 'dispatch' && !await client.hasActiveRun()) {
      // Reserva antes do POST. Um timeout não permite reutilizar o número da tentativa.
      while (ledger.attempts.length < decision.attempt) ledger.attempts.push({ time: now });
      await this.save(ledger);
      const runId = await client.dispatch(slot.id, decision.attempt);
      if (runId !== undefined) ledger.attempts[decision.attempt - 1].runId = runId;
      record('recovery_dispatched', slot.id, { attempt: decision.attempt, reason: decision.reason, runId: runId ?? 'pending' });
    } else if (decision.action === 'exhausted') {
      await this.alert(ledger, decision.reason, decision.attempts);
    } else if (decision.action === 'healthy') {
      record('collection_verified', slot.id, { attempts: ledger.attempts.length });
    } else if (decision.action === 'wait' && decision.reason === 'workflow_in_progress') {
      const current = runs.find(run => run.status !== 'completed' &&
        (ledger.attempts.some(attempt => attempt.runId === run.id) ||
          ledger.attempts.some((_, i) => run.title === runTitle(slot.id, i + 1))));
      if (current) record('recovery_in_progress', slot.id, { runId: current.id });
      if (now - slot.time >= 2 * 3_600_000 && runs.some(run => run.status !== 'completed' && run.created <= slot.time + 3_600_000)) {
        await this.alert(ledger, 'workflow_stalled');
      }
    }
    ledger.errors = 0;
    await this.save(ledger);
  }

  private async alert(ledger: Ledger, reason: string, attempts = ledger.attempts.length): Promise<void> {
    if (ledger.notified) return;
    record('watchdog_alert', ledger.slot, { attempts, reason });
    if (this.env.ALERT_WEBHOOK_URL) {
      try {
        const url = new URL(this.env.ALERT_WEBHOOK_URL);
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Webhook inválido');
        const response = await fetch(url, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, redirect: 'error',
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
    await this.save(ledger);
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
