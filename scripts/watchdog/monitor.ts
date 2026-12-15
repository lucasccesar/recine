import { collected, type Programming } from './programming.ts';
import { grace, latestSlot, maxAttempts, retryInterval, type Slot } from './schedule.ts';

export interface Run {
  id: number;
  event: string;
  status: string;
  conclusion: string | null;
  title: string;
  created: number;
  updated: number;
}

export interface Attempt {
  time: number;
  runId?: number;
  state?: 'uncertain' | 'accepted' | 'rejected' | 'not_found';
}

export interface Ledger {
  slot: string;
  attempts: Attempt[];
  lastTick?: number;
  notified?: boolean;
  errors?: number;
  retryAt?: number;
}

export const runTitle = (slot: string, attempt: number) => 'Recine watchdog ' + slot + ' / ' + attempt;

export function checkSlot(now: number): Slot {
  return latestSlot(now - grace);
}

export function decideRecovery(slot: Slot, now: number, data: Programming | undefined, runs: Run[], ledger: Ledger) {
  if (collected(data, slot, now)) return { action: 'healthy' } as const;
  if (slot.time < latestSlot(now).time) return { action: 'wait', reason: 'next_schedule_grace' } as const;
  if (runs.some(run => run.status !== 'completed')) return { action: 'wait', reason: 'workflow_in_progress' } as const;

  const relevant = runs.filter(run => run.created >= slot.time && ['schedule', 'workflow_dispatch'].includes(run.event));
  // Os títulos também permitem recuperar a contagem quando a resposta HTTP do dispatch se perdeu.
  const count = Math.max(ledger.attempts.length, ...Array.from({ length: maxAttempts }, (_, i) => i + 1)
    .filter(index => runs.some(run => run.title === runTitle(slot.id, index))));
  const latest = Math.max(...relevant.map(run => run.updated), ...ledger.attempts.map(attempt => attempt.time),
    data?.attemptedAt || 0);
  if (now - latest < retryInterval) return { action: 'wait', reason: 'retry_interval' } as const;

  const reason = !data ? 'published_metadata_unavailable'
    : data.attemptedAt >= slot.time ? 'incomplete_collection'
    : relevant.length ? 'collection_or_publication_failed' : 'missing_schedule';
  return count >= maxAttempts ? { action: 'exhausted', reason, attempts: count } as const
    : { action: 'dispatch', attempt: count + 1, reason } as const;
}
