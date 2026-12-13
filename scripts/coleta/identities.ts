import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import type { Movie } from '../../src/app/core/models/schedule.ts';

const id = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/);
const text = z.string().trim().min(1);
const schema = z.array(z.object({
  id, aliasIds: z.array(id).optional(), title: text, originalTitle: text.optional(),
  externalIds: z.object({ ingresso: text.optional(), velox: text.optional() }),
  tmdbId: z.number().int().positive().optional(), isRerelease: z.boolean().optional(),
  specialScreening: z.literal('compilation').optional(),
}));

const keys = (movie: Movie) => [movie.id, ...movie.aliasIds ?? [],
  ...Object.entries(movie.externalIds).map(([source, external]) => source + ':' + external)];

export function parseIdentities(input: unknown): Movie[] {
  return schema.parse(input).map(identity => ({ ...identity, genres: [] }));
}

export async function readIdentities(path: string): Promise<Movie[]> {
  try {
    return parseIdentities(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

export function mergeIdentities(history: readonly Movie[], movies: readonly Movie[]) {
  const active = new Set(movies.flatMap(keys));
  return schema.parse([...history.filter(movie => !keys(movie).some(key => active.has(key))), ...movies]
    .sort((a, b) => a.id.localeCompare(b.id)));
}
