import { readJson, request, RequestFailure, type ReportRequest } from './http.ts';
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

export async function readPublished(fetcher = fetch, report?: ReportRequest): Promise<Programming> {
  const options = { service: 'pages' as const, timeout: 15_000, fetcher, report, init: { cache: 'no-store' as const } };
  const readEdition = async () => {
    const snapshot = await request(origin + '/data/real/current.json', options, async response => {
      const body = await readJson(response);
      if (!object(body) || typeof body['snapshot'] !== 'string' || !uuid.test(body['snapshot'])) {
        throw new RequestFailure('invalid_response', response.status);
      }
      return body['snapshot'];
    });
    return request(origin + '/data/real/' + snapshot + '/atualizacao.json', options, async response => {
      const body = await readJson(response);
      try {
        return programming(body);
      } catch {
        throw new RequestFailure('invalid_response', response.status);
      }
    });
  };
  try {
    return await readEdition();
  } catch (error) {
    // Uma publicação simultânea pode trocar o ponteiro antes da leitura do snapshot.
    if (!(error instanceof RequestFailure) || error.status !== 404) throw error;
    return readEdition();
  }
}

export function chooseWorkflowMode(slot: Slot, now: number, stored: Programming, published?: Programming) {
  if (slot.time > now) throw new Error('Horário de coleta ainda não chegou');
  if (slot.time < latestSlot(now).time || collected(published, slot, now)) return 'skip';
  return collected(stored, slot, now) ? 'deploy' : 'collect';
}
