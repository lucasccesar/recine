import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { z } from 'zod';
import { validateSchedule } from '../../src/app/core/utils/validate.ts';
import { mergeIdentities, parseIdentities, readIdentities } from '../coleta/identities.ts';
import { excludedPerformances, providerLinks, specialScreenings, tmdbLinks } from '../coleta/movie-links.ts';
import { parseTmdbCache } from '../coleta/tmdb.ts';

const catalogPath = 'public/data/real';
const cachePath = '.cache/recine';
const files = { movies: 'filmes.json', cinemas: 'cinemas.json', sessions: 'sessoes.json', update: 'atualizacao.json' } as const;
const pointerSchema = z.object({ snapshot: z.string().uuid() });
const manifestSchema = z.object({
  version: z.literal(1), snapshot: z.string().uuid(), checksums: z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/)),
});
const json = (buffer: Buffer): unknown => JSON.parse(buffer.toString('utf8'));
export const encode = (value: unknown) => Buffer.from(JSON.stringify(value, null, 2) + '\n');

export async function readInside(root: string, file: string): Promise<Buffer> {
  const path = join(root, file);
  const record = await lstat(path);
  const resolved = relative(await realpath(root), await realpath(path));
  if (!record.isFile() || resolved === '..' || resolved.startsWith('..' + sep) || isAbsolute(resolved)) {
    throw new Error('Arquivo fora do diretório autorizado: ' + file);
  }
  return readFile(path);
}

export async function atomicFile(path: string, data: Buffer): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const temp = path + '.' + randomUUID() + '.tmp';
  await writeFile(temp, data, { flag: 'wx' });
  await rename(temp, path);
}

export function assertSafe(data: Buffer): void {
  const token = process.env['TMDB_READ_ACCESS_TOKEN']?.trim();
  const content = data.toString('utf8');
  if ((token && content.includes(token)) || /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|eyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,})\b/.test(content)) {
    throw new Error('Possível credencial encontrada no estado ou nos arquivos públicos.');
  }
}

export async function readCatalog(root: string) {
  const pointer = await readInside(root, 'current.json');
  const { snapshot } = pointerSchema.parse(json(pointer));
  const entries = await Promise.all(Object.entries(files).map(async ([key, name]) =>
    [key, await readInside(root, snapshot + '/' + name)] as const));
  const raw = Object.fromEntries(entries);
  const schedule = validateSchedule({
    movies: json(raw['movies']), cinemas: json(raw['cinemas']), sessions: json(raw['sessions']), update: json(raw['update']),
  });
  if (schedule.update.mock || !schedule.sessions.length) throw new Error('A publicação requer um catálogo real com sessões.');
  const payload = [['current.json', pointer], ...Object.entries(files).map(([key, name]) =>
    [snapshot + '/' + name, raw[key]])] as [string, Buffer][];
  for (const [, bytes] of payload) assertSafe(bytes);
  return { snapshot, schedule, payload };
}

const hash = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const payloadPaths = (snapshot: string) => [
  'catalog/current.json', ...Object.values(files).map(name => 'catalog/' + snapshot + '/' + name),
  'tmdb.json', 'identities.json', 'rules.json', '.gitattributes',
];

export async function exportState(workspace: string, destination: string): Promise<string> {
  const { snapshot, schedule, payload } = await readCatalog(join(workspace, catalogPath));
  const cache = join(workspace, cachePath);
  let tmdb = { version: 1 as const, entries: {} };
  try {
    tmdb = parseTmdbCache(json(await readInside(cache, 'tmdb.json')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw new Error('Cache do TMDB inválido. O estado anterior foi mantido.');
  }
  const history = mergeIdentities(await readIdentities(join(cache, 'identities.json')), schedule.movies);
  const state: [string, Buffer][] = [
    ...payload.map(([name, bytes]): [string, Buffer] => ['catalog/' + name, bytes]),
    ['tmdb.json', encode(tmdb)],
    ['identities.json', encode(history)],
    ['rules.json', encode({ providerLinks, tmdbLinks, specialScreenings, excludedPerformances })],
    ['.gitattributes', Buffer.from('* -text\n')],
  ];
  const manifest = encode({ version: 1, snapshot, checksums: Object.fromEntries(state.map(([name, bytes]) => [name, hash(bytes)])) });
  for (const [, bytes] of state) assertSafe(bytes);
  await mkdir(dirname(destination), { recursive: true });
  await mkdir(destination);
  for (const [name, bytes] of [...state, ['manifest.json', manifest] as const]) {
    const path = join(destination, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes, { flag: 'wx' });
  }
  return snapshot;
}

export async function restoreState(source: string, workspace: string): Promise<string> {
  const manifest = manifestSchema.parse(json(await readInside(source, 'manifest.json')));
  const paths = payloadPaths(manifest.snapshot);
  if (Object.keys(manifest.checksums).length !== paths.length) throw new Error('Manifesto do estado inconsistente.');
  const state = new Map(await Promise.all(paths.map(async name => {
    const bytes = await readInside(source, name);
    if (manifest.checksums[name] !== hash(bytes)) throw new Error('Integridade do estado inválida: ' + name);
    assertSafe(bytes);
    return [name, bytes] as const;
  })));
  const catalog = await readCatalog(join(source, 'catalog'));
  if (catalog.snapshot !== manifest.snapshot) throw new Error('O catálogo aponta para outra edição.');
  parseTmdbCache(json(state.get('tmdb.json')!));
  parseIdentities(json(state.get('identities.json')!));

  await atomicFile(join(workspace, cachePath, 'tmdb.json'), state.get('tmdb.json')!);
  await atomicFile(join(workspace, cachePath, 'identities.json'), state.get('identities.json')!);
  const destination = join(workspace, catalogPath);
  for (const [file, bytes] of [...catalog.payload.slice(1), catalog.payload[0]]) {
    await atomicFile(join(destination, file), bytes);
  }
  return catalog.snapshot;
}
