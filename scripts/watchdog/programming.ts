import { latestSlot, type Slot } from './schedule.ts';

const origin = 'https://recine.pages.dev';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const time = (value: unknown) => typeof value === 'string' ? Date.parse(value) : NaN;

export interface Programming {
  attemptedAt: number;
  ingressoAt: number;
  veloxAt: number;
}

export function programming(update: unknown): Programming {
  if (!object(update) || update['mock'] !== false || !object(update['sources'])) {
    throw new Error('Metadados da programação inválidos');
  }
  const collection = update['collection'];
  const sources = update['sources'];
  const attemptedAt = object(collection) ? time(collection['attemptedAt']) : NaN;
  const completeAt = (name: string) => {
    const info = sources[name];
    return object(info) && info['status'] === 'ok' ? time(info['updatedAt']) : NaN;
  };
  return { attemptedAt, ingressoAt: completeAt('ingresso'), veloxAt: completeAt('velox') };
}

export function collected(data: Programming | undefined, slot: Slot, now: number): boolean {
  return !!data && [data.attemptedAt, data.ingressoAt, data.veloxAt]
    .every(timestamp => timestamp >= slot.time && timestamp <= now);
}

export async function readPublished(fetcher = fetch): Promise<Programming> {
  const request = (path: string) => fetcher(origin + path, {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(3_000),
  });
  for (let attempt = 0; attempt < 2; attempt++) {
    const pointer = await request('/data/real/current.json');
    if (!pointer.ok) throw new Error('Ponteiro do Pages: HTTP ' + pointer.status);
    const body: unknown = await pointer.json();
    if (!object(body) || typeof body['snapshot'] !== 'string' || !uuid.test(body['snapshot'])) {
      throw new Error('Ponteiro publicado inválido');
    }
    const update = await request('/data/real/' + body['snapshot'] + '/atualizacao.json');
    if (update.ok) return programming(await update.json());
    if (update.status !== 404 || attempt === 1) throw new Error('Metadados do Pages: HTTP ' + update.status);
  }
  throw new Error('Edição publicada indisponível');
}

export function chooseWorkflowMode(slot: Slot, now: number, stored: Programming, published?: Programming) {
  if (slot.time > now) throw new Error('Horário de coleta ainda não chegou');
  if (slot.time < latestSlot(now).time || collected(published, slot, now)) return 'skip';
  return collected(stored, slot, now) ? 'deploy' : 'collect';
}
