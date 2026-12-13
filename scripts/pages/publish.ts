import { exec } from 'node:child_process';
import { appendFile, mkdir, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import type { CollectionReport, Schedule } from '../../src/app/core/models/schedule.ts';
import { SOURCES } from '../../src/app/core/models/schedule.ts';
import { assertSafe, readCatalog, readInside } from './state.ts';

export async function stageSite(workspace: string, destination: string): Promise<string> {
  const { snapshot, schedule, payload } = await readCatalog(join(workspace, 'public/data/real'));
  const build = join(workspace, 'dist/recine/browser');
  const html = (await readInside(build, 'index.html')).toString('utf8');
  if (!html.includes('<base href="/">')) throw new Error('O build deve usar base href na raiz.');
  const root = await readdir(build);
  const bundles = root.filter(name => /^(?:main|chunk|polyfills)-[\w-]+\.js$|^styles-[\w-]+\.css$/.test(name));
  if (!bundles.some(name => name.startsWith('main-')) || !bundles.some(name => name.startsWith('chunk-'))) {
    throw new Error('Bundles do Angular ausentes no build.');
  }
  for (const [, name] of html.matchAll(/(?:src|href)="((?:main|styles|polyfills)-[^"]+)"/g)) {
    if (!bundles.includes(name)) throw new Error('Referência do Angular ausente: ' + name);
  }
  const media = (await readdir(join(build, 'media'))).filter(name => /^[\w.-]+\.woff2?$/.test(name));
  const fonts = media.map(name => 'media/' + name);
  const artwork = schedule.movies.flatMap(movie =>
    [movie.poster, movie.providerPosterUrl, movie.tmdbPosterUrl, movie.tmdbFallbackPosterUrl, movie.backdrop, movie.trailerUrl])
    .filter((value): value is string => typeof value === 'string'
      && /^images\/(?:[\w-]+\/)*[\w.-]+\.(?:avif|gif|jpe?g|png|svg|webp|mp4|webm)$/i.test(value));
  const paths = [...new Set(['index.html', ...bundles, ...fonts,
    'images/auditorio.webp', 'images/favicon.svg', 'images/tmdb.svg', ...artwork])];

  const immutable = [
    ...[...bundles, ...fonts].filter(name => /-[A-Za-z0-9_-]{8}\.(?:js|css|woff2?)$/.test(name)),
    ...payload.filter(([name]) => name !== 'current.json').map(([name]) => 'data/real/' + name),
  ];
  const headers = [
    '/*\n  Cache-Control: public, max-age=0, must-revalidate',
    ...immutable.map(path => '/' + path + '\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable'),
  ];
  if (headers.length > 100) throw new Error('O pacote excede o limite de regras de cabeçalhos do Cloudflare Pages.');

  await mkdir(dirname(destination), { recursive: true });
  await mkdir(destination);
  for (const name of paths) {
    const bytes = await readInside(build, name);
    if (/\.(?:html|js|css|svg)$/.test(name)) assertSafe(bytes);
    const path = join(destination, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  for (const [name, bytes] of payload) {
    const path = join(destination, 'data/real', name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
  }
  await writeFile(join(destination, '_headers'), headers.join('\n\n') + '\n');
  // A raiz usa o fallback de SPA. As subpastas precisam devolver 404 para recursos ausentes.
  const notFound = '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Arquivo não encontrado</title>';
  for (const folder of ['data', 'images', 'media']) {
    await mkdir(join(destination, folder), { recursive: true });
    await writeFile(join(destination, folder, '404.html'), notFound + '<h1>Arquivo não encontrado</h1><a href="/">Voltar ao Recine</a>\n');
  }
  return snapshot;
}

interface FinishedCollection extends CollectionReport {
  published: boolean;
  complete: boolean;
  tmdb?: Schedule['update']['tmdb'];
}

type RunCollection = (workspace: string) => Promise<{ stdout: string; exit: number }>;
const execute = promisify(exec);
const runCollection: RunCollection = async workspace => {
  try {
    const { stdout } = await execute('npm run --silent coleta', { cwd: workspace, maxBuffer: 3_000_000 });
    return { stdout, exit: 0 };
  } catch (error) {
    const result = error as { stdout?: string; code?: number };
    return { stdout: result.stdout ?? '', exit: Number.isInteger(result.code) ? Number(result.code) : 2 };
  }
};

const localTime = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Recife', dateStyle: 'short', timeStyle: 'short' });
const stamp = (date: string | undefined) => date && Number.isFinite(Date.parse(date)) ? localTime.format(new Date(date)) : 'sem registro';
const label = (value: string) => value.replace(/[<>|\r\n`]/g, ' ');
const errorLabel = (error?: string) => error?.match(/\bHTTP [45]\d\d\b/)?.[0]
  ?? (error && /timeout|rede/i.test(error) ? 'Falha de rede ou timeout' : 'Resposta inválida ou falha de coleta');

function collectionSummary(previous: Schedule, selected: Schedule, report?: FinishedCollection, failure?: string): string {
  const old = new Set(previous.movies.map(movie => movie.id));
  const current = new Set(selected.movies.map(movie => movie.id));
  const tmdb = report?.tmdb;
  const lines = [
    '## Programação do Recine', '',
    '- Execução em ' + localTime.format(new Date()) + ' (America/Recife)',
    '- Coleta ' + (failure ? 'bloqueou o deploy — ' + failure : report ? report.complete ? 'concluída' : 'parcial com dados preservados' : 'dispensada nesta publicação de código'),
    '- ' + selected.cinemas.length + ' cinemas, ' + selected.movies.length + ' filmes, ' + selected.sessions.length + ' sessões',
    '- ' + [...current].filter(id => !old.has(id)).length + ' filmes novos e ' + [...old].filter(id => !current.has(id)).length + ' removidos', '',
    '| Fornecedor | Status | Última coleta completa (Recife) | Requisições de programação |',
    '| --- | --- | --- | ---: |',
  ];
  for (const source of ['ingresso', 'velox'] as const) {
    const fallback = selected.update.sources[source];
    const jobs = report?.scopes?.[source];
    const summary = jobs?.length && jobs.every(job => job.status === 'error') ? 'error'
      : jobs?.some(job => job.status === 'error') ? 'partial' : fallback.status;
    lines.push('| ' + SOURCES[source] + ' | ' + summary + ' | ' + stamp(fallback.updatedAt)
      + ' | ' + (report?.requests?.[source]?.programming ?? 0) + ' |');
  }
  lines.push('', '- TMDB: ' + (tmdb?.matched ?? selected.movies.filter(movie => movie.tmdbId).length)
    + ' correspondências, ' + (tmdb?.cached ?? 0) + ' registros reutilizados do cache nesta execução');
  if (tmdb) {
    lines.push('- TMDB (' + tmdb.status + '): ' + tmdb.requests.search + ' buscas, ' + tmdb.requests.details + ' consultas de detalhes, '
      + tmdb.ambiguous + ' casos ambíguos, ' + tmdb.unmatched + ' sem correspondência e ' + tmdb.errors.length + ' tipos de erro');
    for (const error of tmdb.errors) {
      lines.push('- TMDB · ' + (/cache/i.test(error) ? 'Falha de leitura ou gravação do cache' : errorLabel(error)));
    }
  }
  lines.push('- Cinemas: ' + selected.cinemas.map(cinema =>
    label(cinema.shortName) + ' (' + selected.sessions.filter(row => row.cinemaId === cinema.id).length + ')').join(', '));
  for (const source of ['ingresso', 'velox'] as const) {
    for (const scope of report?.scopes?.[source] ?? []) {
      if (scope.status === 'error') lines.push('- ' + SOURCES[source] + ' · ' + label(scope.target)
        + (scope.date ? ' · ' + scope.date : '') + ' · ' + errorLabel(scope.error));
    }
  }
  return lines.join('\n') + '\n';
}

export async function preparePublication(workspace: string, collect: boolean, summaryPath?: string, run = runCollection) {
  const dir = join(workspace, 'public/data/real');
  const before = await readCatalog(dir);
  let report: FinishedCollection | undefined;
  let selected = before;
  let failure: string | undefined;
  if (collect) {
    const { stdout, exit } = await run(workspace);
    try {
      report = JSON.parse(stdout) as FinishedCollection;
      const jobs = [...report?.scopes?.ingresso ?? [], ...report?.scopes?.velox ?? []];
      if (!report?.published || !jobs.some(scope => scope.status === 'ok' || scope.status === 'empty')) {
        failure = 'nenhum escopo foi atualizado com sucesso';
      } else if ((exit !== 0 && exit !== 1) || report.complete !== (exit === 0)) {
        failure = 'a execução da coleta terminou de forma inesperada';
      } else {
        const candidate = await readCatalog(dir);
        if (candidate.snapshot !== before.snapshot && candidate.schedule.update.collection?.attemptedAt === report.attemptedAt) {
          selected = candidate;
        } else failure = 'o catálogo não corresponde ao relatório da coleta';
      }
    } catch {
      failure = 'a coleta não gerou um catálogo real válido';
    }
  }
  if (summaryPath) await appendFile(summaryPath, collectionSummary(before.schedule, selected.schedule, report, failure));
  if (failure) throw new Error(failure);
  return selected.snapshot;
}
