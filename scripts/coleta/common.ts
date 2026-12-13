import { createHash } from 'node:crypto';
import { z } from 'zod';
import type { Format, Language, Movie, Rating, Session } from '../../src/app/core/models/schedule.ts';
import { RATINGS } from '../../src/app/core/models/schedule.ts';
import { isDateKey } from '../../src/app/core/utils/dates.ts';

export type Film = Omit<Movie, 'id' | 'externalIds'> & { externalId: string; exclusionReason?: string };
export type Showing = { film: Film; session: Omit<Session, 'movieId'> };
export type Extracted = { dates: string[]; rows: Showing[] };

export const string = z.string().trim().min(1);
export const optionalText = z.string().trim().nullish().transform(value => value || undefined);
export const externalId = z.union([string, z.number().int().nonnegative()]).transform(String);
export const dateKey = string.refine(isDateKey, 'Data inválida');
export const time = /^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/;

export function stableId(prefix: string, ...parts: string[]): string {
  return prefix + '-' + createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
}

export const normalizeText = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function secureUrl(value?: string, base?: string): string | undefined {
  if (!value || /^[#?]/.test(value)) return;
  try {
    const url = new URL(value, base);
    if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
  } catch { /* Optional link omitted. */ }
  return undefined;
}

export function duration(value?: string | number | null): number | undefined {
  const raw = String(value ?? '').trim();
  const minutes = /^(\d+)\s*(?:min)?$/i.exec(raw);
  const hours = /^(\d+)h(?:\s*(\d{1,2})(?:\s*min)?)?$/i.exec(raw);
  const result = minutes ? Number(minutes[1]) : Number(hours?.[1]) * 60 + Number(hours?.[2] ?? 0);
  if (Number.isSafeInteger(result) && result > 0) return result;
  return undefined;
}

export function rating(value?: string): Rating | undefined {
  const label = normalizeText(value ?? '');
  if (label === 'livre') return 'L';
  return RATINGS.find(item => label === item.toLowerCase()
    || label === item + ' anos' || label === 'a' + item || label === 'a ' + item);
}

const languages: Record<string, Language> = {
  dub: 'dublado', dublado: 'dublado', dublada: 'dublado',
  leg: 'legendado', legendado: 'legendado', legendada: 'legendado',
  nac: 'nacional', nacional: 'nacional',
};

const formats: Record<string, Format> = {
  '2d': '2D', normal: '2D', '3d': '3D', imax: 'IMAX', xd: 'XD', vip: 'VIP',
  xplus: 'XPLUS', 'x plus': 'XPLUS', '4dx': '4DX', 'infinity vision': 'Infinity Vision',
};

export function presentation(tags: string[]): Pick<Session, 'language' | 'format' | 'formats' | 'attributes'> {
  const labels = [...new Set(tags.map(normalizeText))];
  const possibleLanguages = new Set(labels.filter(tag => Object.hasOwn(languages, tag)).map(tag => languages[tag]));
  const detected = [...new Set(labels.filter(tag => Object.hasOwn(formats, tag)).map(tag => formats[tag]))];
  if (detected.includes('3D') && detected.includes('2D')) detected.splice(detected.indexOf('2D'), 1);
  const format = detected.find(tag => tag !== '2D' && tag !== '3D') ?? detected[0];
  return {
    language: possibleLanguages.size === 1 ? [...possibleLanguages][0] : undefined,
    format, formats: detected.length > 1 ? detected : undefined,
    attributes: tags.length ? [...new Set(tags)] : undefined,
  };
}

export function localInstant(date: string, clock: string): string {
  if (!isDateKey(date) || !time.test(clock)) throw new Error('Data ou horário da sessão inválido');
  // Recife usa UTC-3, sem horário de verão no período coberto pela programação.
  return date + 'T' + clock + (clock.length === 5 ? ':00' : '') + '-03:00';
}

export function datePart(value?: string): string | undefined {
  const day = value?.slice(0, 10);
  return day && isDateKey(day) ? day : undefined;
}
