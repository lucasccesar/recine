import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { withSnapshot } from '../coleta/snapshot.ts';
import { preparePublication, stageSite } from './publish.ts';
import { encode, exportState, readCatalog, restoreState } from './state.ts';

const fixture = fileURLToPath(new URL('../../public/data/real/', import.meta.url));
const time = '2026-12-13T13:18:00Z';
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, stdio: 'pipe' });

async function save(path: string, contents: Buffer | string) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, contents);
}

function exampleCache(id: string) {
  return {
    version: 1, entries: {
      [id]: { status: 'matched', fingerprint: 'actual', checkedAt: time, data: { tmdbId: 42, synopsis: 'Sinopse' } },
      'filme-ausente': { status: 'unmatched', candidates: [], fingerprint: 'anterior', checkedAt: time },
    },
  };
}

test('estado preserva catálogo, cache e identidades em um checkout limpo, mantendo apenas a edição ativa', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recine-state-'));
  try {
    const workspace = join(root, 'first');
    const source = await readCatalog(fixture);
    const cache = exampleCache(source.schedule.movies[0].id);
    const cachePath = '.cache/recine';
    for (const [path, bytes] of source.payload) await save(join(workspace, 'public/data/real', path), bytes);
    await save(join(workspace, cachePath, 'tmdb.json'), encode(cache));
    await save(join(workspace, cachePath, 'identities.json'), encode([
      { id: 'filme-ausente', title: 'Filme fora de cartaz', externalIds: { velox: '99' }, aliasIds: ['filme-antigo'] },
    ]));
    await save(join(workspace, 'public/data/real/anterior/arquivo.txt'), 'antigo');
    await save(join(workspace, '.env'), 'DADO_LOCAL=valor-de-teste');
    const bundle = join(root, 'recine-state');
    assert.equal(await exportState(workspace, bundle), source.snapshot);
    assert.deepEqual((await readdir(join(bundle, 'catalog'))).sort(), [source.snapshot, 'current.json'].sort());
    assert.deepEqual((await readdir(bundle)).sort(), ['.gitattributes', 'catalog', 'identities.json', 'manifest.json', 'rules.json', 'tmdb.json']);

    const branch = join(root, 'branch');
    const checkout = join(root, 'checkout');
    await mkdir(branch);
    git(branch, 'init', '-b', 'recine-data');
    git(branch, 'config', 'core.autocrlf', 'true');
    await cp(bundle, join(branch, 'recine-state'), { recursive: true });
    git(branch, 'add', 'recine-state');
    git(branch, '-c', 'user.name=Recine test', '-c', 'user.email=recine@example.invalid',
      '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=disabled-hooks', 'commit', '-m', 'Estado local');
    git(root, '-c', 'core.autocrlf=true', 'clone', '--branch', 'recine-data', branch, checkout);
    const clean = join(root, 'clean');
    assert.equal(await restoreState(join(checkout, 'recine-state'), clean), source.snapshot);
    const recovered = await readCatalog(join(clean, 'public/data/real'));
    assert.deepEqual(recovered.schedule, source.schedule);
    assert.deepEqual(JSON.parse(await readFile(join(clean, cachePath, 'tmdb.json'), 'utf8')), cache);
    assert.match(await readFile(join(clean, cachePath, 'identities.json'), 'utf8'), /filme-antigo/);
    assert.match(await readFile(join(bundle, 'rules.json'), 'utf8'), /969681/);
    const repeat = join(root, 'recine-state-repeat');
    await exportState(clean, repeat);
    assert.equal(await readFile(join(bundle, 'manifest.json'), 'utf8'), await readFile(join(repeat, 'manifest.json'), 'utf8'));

    await save(join(bundle, 'tmdb.json'), '{}');
    await assert.rejects(restoreState(bundle, clean), /Integridade/);
    assert.equal((await readCatalog(join(clean, 'public/data/real'))).snapshot, source.snapshot);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('publicação de código reaproveita dados e uma falha integral impede atualização; parcial válida pode publicar', async () => {
  const root = await mkdtemp(join(tmpdir(), 'recine-publish-'));
  try {
    const source = await readCatalog(fixture);
    const dir = join(root, 'public/data/real');
    const summary = join(root, 'summary.md');
    for (const [path, bytes] of source.payload) await save(join(dir, path), bytes);
    const report: NonNullable<typeof source.schedule.update.collection> = {
      attemptedAt: time, requests: { ingresso: { programming: 6 }, velox: { programming: 1 } },
      scopes: { ingresso: [{ target: 'cinema', dates: [], status: 'error', sessions: 0, error: 'HTTP 403 segredo' }],
        velox: [{ target: 'RSV', dates: [], status: 'error', sessions: 0, error: 'HTTP 429 segredo' }] },
      duplicateFilms: 0, duplicateSessions: 0, retainedSessions: source.schedule.sessions.length,
    };
    assert.equal(await preparePublication(root, false, summary, async () => assert.fail('Push tentou coletar')), source.snapshot);
    await assert.rejects(preparePublication(root, true, summary, async () => ({
      stdout: JSON.stringify({ ...report, complete: false, published: false }), exit: 1,
    })), /nenhum escopo/);
    assert.equal((await readCatalog(dir)).snapshot, source.snapshot);
    assert.match(await readFile(summary, 'utf8'), /HTTP 429/);
    assert.doesNotMatch(await readFile(summary, 'utf8'), /segredo/);
    report.scopes.ingresso[0].status = 'ok';
    const next = await preparePublication(root, true, summary, async () => {
      await withSnapshot(dir, async () => ({ schedule: {
        ...source.schedule, update: { ...source.schedule.update, collection: report, updatedAt: time },
      } }));
      return { stdout: JSON.stringify({ ...report, complete: false, published: true }), exit: 1 };
    });
    assert.notEqual(next, source.snapshot);

    const build = join(root, 'dist/recine/browser');
    const outputs = ['main-ABCDEFG1.js', 'chunk-AbCdE-G2.js', 'styles-ABCDEFG3.css', 'media/font-ABCDEFG4.woff2',
      'media/font.woff2', 'images/auditorio.webp', 'images/favicon.svg', 'images/tmdb.svg',
      'images/posters/mock.webp', 'data/filmes.json', '.env', '_worker.js', 'fixtures/private.html'];
    for (const file of outputs) await save(join(build, file), 'file');
    await save(join(build, 'index.html'), '<base href="/"><script src="main-ABCDEFG1.js"></script><link href="styles-ABCDEFG3.css">');
    const site = join(root, 'site');
    assert.equal(await stageSite(root, site), next);
    assert.equal((await readCatalog(join(site, 'data/real'))).snapshot, next);
    assert.match(await readFile(join(site, 'data/404.html'), 'utf8'), /href="\/"/);
    const headers = await readFile(join(site, '_headers'), 'utf8');
    assert.ok(headers.startsWith('/*\n  Cache-Control: public, max-age=0, must-revalidate\n'));
    const immutableRule = (path: string) =>
      '/' + path + '\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable';
    for (const path of ['main-ABCDEFG1.js', 'chunk-AbCdE-G2.js', 'media/font-ABCDEFG4.woff2',
      'data/real/' + next + '/filmes.json']) assert.ok(headers.includes(immutableRule(path)));
    for (const path of ['index.html', 'data/real/current.json', 'images/auditorio.webp', 'media/font.woff2']) {
      assert.ok(!headers.includes(immutableRule(path)));
    }
    await assert.rejects(readFile(join(site, '404.html')), /ENOENT/);
    await assert.rejects(readFile(join(site, 'data/filmes.json')), /ENOENT/);
    await assert.rejects(readFile(join(site, 'images/posters/mock.webp')), /ENOENT/);
    await assert.rejects(readFile(join(site, '.env')), /ENOENT/);
    await assert.rejects(readFile(join(site, '_worker.js')), /ENOENT/);
    await assert.rejects(readFile(join(site, 'fixtures/private.html')), /ENOENT/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
