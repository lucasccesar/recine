import { randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Schedule } from '../../src/app/core/models/schedule.ts';
import { validateSchedule } from '../../src/app/core/utils/validate.ts';

const pointerSchema = z.object({ snapshot: z.string().uuid().nullable() });
const files = { movies: 'filmes.json', cinemas: 'cinemas.json', sessions: 'sessoes.json', update: 'atualizacao.json' } as const;
const encode = (data: unknown) => JSON.stringify(data, null, 2) + '\n';
const read = async (path: string): Promise<unknown> => JSON.parse(await readFile(path, 'utf8'));

async function readPrevious(root: string): Promise<Schedule | undefined> {
  let pointer: unknown;
  try {
    pointer = await read(join(root, 'current.json'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  const { snapshot } = pointerSchema.parse(pointer);
  if (!snapshot) return;
  const directory = join(root, snapshot);
  const entries = await Promise.all(Object.entries(files).map(async ([key, name]) => [key, await read(join(directory, name))]));
  const values = Object.fromEntries(entries);
  const schedule = validateSchedule({ movies: values.movies, cinemas: values.cinemas, sessions: values.sessions, update: values.update });
  if (schedule.update.mock) throw new Error('O snapshot anterior de dados reais contém programação simulada');
  return schedule;
}

export async function withSnapshot<T extends { schedule?: Schedule }>(
  root: string, work: (previous?: Schedule) => Promise<T>,
): Promise<T> {
  await mkdir(root, { recursive: true });
  const lock = join(root, '.coleta.lock');
  const handle = await open(lock, 'wx').catch(error => {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('Já existe uma coleta em andamento em ' + root);
    throw error;
  });
  try {
    await handle.writeFile(String(process.pid));
    const result = await work(await readPrevious(root));
    if (!result.schedule) return result;
    const schedule = validateSchedule(result.schedule);
    if (schedule.update.mock) throw new Error('Somente dados reais podem ser publicados neste diretório');

    const snapshot = randomUUID();
    const directory = join(root, snapshot);
    await mkdir(directory);
    await Promise.all(Object.entries(files).map(([key, name]) =>
      writeFile(join(directory, name), encode(schedule[key as keyof Schedule]), { flag: 'wx' })));
    const temporary = join(root, '.' + snapshot + '.tmp');
    await writeFile(temporary, encode({ snapshot }), { flag: 'wx' });
    await rename(temporary, join(root, 'current.json'));
    return result;
  } finally {
    await handle.close();
    await unlink(lock);
  }
}
