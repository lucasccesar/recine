import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { loadEnvFile } from 'node:process';
import { catalogFromSnapshot, mergeConflicts, reconcileMovies } from './catalog.ts';
import { collect } from './collect.ts';
import { cinemas } from './config.ts';
import { createHttp } from './http.ts';
import { withSnapshot } from './snapshot.ts';
import { enrichTmdb } from './tmdb.ts';
import { extractVelox, unwrapVeloxFixture } from './velox.ts';
import { readIdentities } from './identities.ts';

async function run(): Promise<void> {
  const root = new URL('../../', import.meta.url);
  if (process.argv.slice(2).join(' ') === '--fixtures-velox') {
    for (const [target, name] of [['FJN', 'fundacao'], ['RSV', 'moviemax']] as const) {
      const html = await readFile(new URL('fixtures/velox/' + name + '.html', root), 'utf8');
      const { dates, rows } = extractVelox(unwrapVeloxFixture(html), target, '2026-12-12');
      console.log(JSON.stringify({
        target, fixtureDate: '2026-12-12', requests: 0, dates,
        movies: new Set(rows.map(row => row.film.externalId)).size, sessions: rows.length,
        cinemas: [...new Set(rows.map(row => row.session.cinemaId))],
      }, null, 2));
    }
    return;
  }
  const catalogOnly = process.argv.length === 3 && process.argv[2] === '--catalogo-local';
  if (process.argv.length > 2 && !catalogOnly) throw new Error('Opção desconhecida. Use --catalogo-local ou --fixtures-velox.');

  try { loadEnvFile(fileURLToPath(new URL('.env', root))); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('Não foi possível carregar o .env local.');
  }
  const token = process.env['TMDB_READ_ACCESS_TOKEN']?.trim();
  const cache = fileURLToPath(new URL('.cache/recine/tmdb.json', root));
  const output = fileURLToPath(new URL('public/data/real/', root));
  const history = await readIdentities(fileURLToPath(new URL('.cache/recine/identities.json', root)));
  const { schedule, report, complete, beforeExclusions } = await withSnapshot(output, async previous => {
    if (catalogOnly && !previous) throw new Error('O catálogo local requer uma coleta real existente.');
    const result = catalogOnly ? { schedule: previous, report: previous?.update.collection, complete: true }
      : await collect(new Date(), createHttp(), previous, history);
    if (!result.schedule) return { ...result, beforeExclusions: undefined };
    const source = result.schedule;
    const previousIds = new Set(previous?.movies.map(movie => movie.id));
    const original = catalogOnly ? reconcileMovies(source.movies, source.sessions, previousIds) : undefined;
    const initial = original ? { ...source, movies: original.movies, sessions: original.sessions } : source;
    const eligible = catalogFromSnapshot(initial);
    const enriched = await enrichTmdb(eligible.movies, { path: cache, token, preserveMatched: catalogOnly });
    const catalog = reconcileMovies(enriched.movies, eligible.sessions, previousIds);
    const priorConflicts = source.update.catalog?.conflicts ?? [];
    const conflicts = mergeConflicts(priorConflicts, [...original?.conflicts ?? [], ...catalog.conflicts], catalog.movies);
    const excludedEvents = [...source.update.catalog?.excludedEvents ?? [], ...eligible.excludedEvents];
    const updatedReport = result.report && { ...result.report,
      duplicateFilms: catalog.movies.filter(movie => movie.externalIds.ingresso && movie.externalIds.velox).length };
    return {
      ...result, report: updatedReport,
      beforeExclusions: original && { movies: original.movies.length, sessions: original.sessions.length },
      schedule: { ...source, movies: catalog.movies, sessions: catalog.sessions,
        update: { ...source.update, collection: updatedReport, catalog: { conflicts, excludedEvents }, tmdb: enriched.report } },
    };
  });
  console.log(JSON.stringify({
    ...report, published: Boolean(schedule), complete, dates: schedule?.update.dates ?? [],
    programmingRequests: catalogOnly ? { ingresso: 0, velox: 0 } : {
      ingresso: report?.requests.ingresso.programming ?? 0, velox: report?.requests.velox.programming ?? 0,
    },
    catalogOnly, beforeExclusions, catalog: schedule?.update.catalog, tmdb: schedule?.update.tmdb,
    movies: schedule?.movies.length ?? 0, sessions: schedule?.sessions.length ?? 0,
    cinemas: cinemas.map(cinema => ({
      name: cinema.shortName, externalId: cinema.externalId,
      sessions: schedule?.sessions.filter(row => row.cinemaId === cinema.id).length ?? 0,
    })),
  }, null, 2));
  if (!complete) process.exitCode = 1;
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
