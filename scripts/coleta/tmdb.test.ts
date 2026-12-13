import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { Movie, Schedule, Session } from '../../src/app/core/models/schedule.ts';
import { catalogFromSnapshot, eventReason, reconcileMovies } from './catalog.ts';
import { enrichTmdb } from './tmdb.ts';
import { candidateScore, titleForTmdbSearch } from './tmdb-matching.ts';

const when = new Date('2026-12-12T12:00:00Z');
const pt = { id: 90, title: 'Vento do Mar', original_title: 'Sea Wind', release_date: '2026-03-01' };
const older = { ...pt, id: 4, release_date: '1980-03-01' };
const base: Movie = {
  id: 'filme-mar', title: 'Vênto do Mar (Relançamento)', originalTitle: 'Sea Wind', isRerelease: true,
  externalIds: { ingresso: '17' }, genres: ['Drama'], releaseYear: 2026, releaseDate: '2026-12-01',
  durationMinutes: 101, classification: '14', poster: 'https://example.com/poster.webp',
};

test('TMDB escolhe por evidência, prefere mídias PT-BR, conserva dados locais e usa cache positivo e negativo', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'recine-tmdb-'));
  try {
    const path = join(dir, 'tmdb.json');
    const token = 'credencial-ficticia-apenas-para-teste';
    const requests: URL[] = [];
    const fetch: typeof globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      requests.push(url);
      assert.equal(url.origin, 'https://api.themoviedb.org');
      assert.equal(url.searchParams.get('language'), 'pt-BR');
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ' + token);
      assert.equal(init?.redirect, 'error');
      if (url.pathname.endsWith('search/movie')) {
        const title = url.searchParams.get('query');
        const results = title === 'Sem cadastro' ? [] : title === 'Homônimo'
          ? [101, 102].map(id => ({ id, title, original_title: title, release_date: '2026-01-01' }))
          : [older, pt];
        return Response.json({ results, total_pages: 1 });
      }
      assert.equal(url.searchParams.get('append_to_response'), 'videos,images,external_ids,translations,alternative_titles,release_dates,credits');
      const id = Number(url.pathname.split('/').at(-1));
      if ([101, 102].includes(id)) return Response.json({
        id, title: 'Homônimo', original_title: 'Homônimo', release_date: '2026-01-01', runtime: 92,
      });
      assert.equal(id, 90);
      return Response.json({
        ...pt, original_language: 'en', overview: 'Sinopse de reserva', runtime: 93,
        production_countries: [{ iso_3166_1: 'FR' }, { iso_3166_1: 'BR' }],
        backdrop_path: '/fundo.jpg', vote_average: 7.4, vote_count: 42, external_ids: { imdb_id: 'tt1234567' },
        images: { posters: [{ file_path: '/ingles.jpg', iso_639_1: 'en' }, { file_path: '/portugues.jpg', iso_639_1: 'pt' }] },
        translations: { translations: [{ iso_639_1: 'pt', iso_3166_1: 'BR', data: { overview: 'Sinopse brasileira' } }] },
        videos: { results: [
          { site: 'YouTube', key: '01234567890', name: 'Official Trailer', type: 'Trailer', iso_639_1: 'en', official: true },
          { site: 'YouTube', key: 'abcdefghijk', name: 'Trailer brasileiro', type: 'Trailer', iso_639_1: 'pt', iso_3166_1: 'BR' },
          { site: 'YouTube', key: 'abcdefghijk', type: 'Trailer', iso_639_1: 'en' },
          { site: 'YouTube', key: 'behind12345', name: 'Bastidores', type: 'Behind the Scenes', iso_639_1: 'pt',
            published_at: '2026-11-22T12:00:00.000Z' },
          { site: 'YouTube', key: 'inválido', type: 'Trailer' },
          { site: 'Vimeo', key: '12345678901', type: 'Trailer' },
        ] },
      });
    };
    const films: Movie[] = [base, { id: 'sem-cadastro', title: 'Sem cadastro', genres: [], externalIds: {} },
      { id: 'homonimo', title: 'Homônimo', releaseYear: 2026, genres: [], externalIds: {} }];
    const first = await enrichTmdb(films, { path, token, now: when, fetch });
    assert.deepEqual(first.report.requests, { search: 4, details: 3 });
    assert.equal(first.report.matched, 1);
    assert.equal(first.report.ambiguous, 1);
    assert.equal(first.report.unmatched, 1);
    const ambiguity = first.report.review.find(row => row.status === 'ambiguous');
    assert.deepEqual(ambiguity?.candidates, [101, 102]);
    assert.equal(ambiguity?.evidence?.length, 2);
    assert.ok(ambiguity?.evidence?.every(row => row.title === 'Homônimo' && row.year === 2026
      && row.durationMinutes === 92 && row.score > 0 && row.decision === 'rejected' && row.reasons.length));
    const matched = first.movies[0];
    assert.equal(matched.tmdbId, 90);
    assert.equal(matched.imdbId, 'tt1234567');
    assert.equal(matched.synopsis, 'Sinopse brasileira');
    assert.equal(matched.tmdbPosterUrl, 'https://image.tmdb.org/t/p/w500/portugues.jpg');
    assert.equal(matched.tmdbFallbackPosterUrl, 'https://image.tmdb.org/t/p/w500/ingles.jpg');
    assert.equal(matched.providerPosterUrl, base.poster);
    assert.equal(matched.trailerUrl, 'https://www.youtube.com/watch?v=abcdefghijk');
    assert.deepEqual(matched.tmdbVideos?.map(video => [video.key, video.name, video.type]), [
      ['abcdefghijk', 'Trailer brasileiro', 'Trailer'], ['01234567890', 'Official Trailer', 'Trailer'],
      ['behind12345', 'Bastidores', 'Behind the Scenes'],
    ]);
    assert.equal(matched.tmdbVideos?.[2].publishedAt, '2026-11-22T12:00:00.000Z');
    assert.equal(matched.isNational, true);
    assert.equal(matched.durationMinutes, 101);
    assert.equal(matched.classification, '14');
    assert.equal(matched.releaseDate, base.releaseDate);
    assert.equal(matched.voteCount, 42);
    assert.ok(!(await readFile(path, 'utf8')).includes(token));

    const again = await enrichTmdb(films, { path, token, now: when, fetch });
    assert.equal(again.report.cached, 3);
    assert.equal(requests.length, 7);
    assert.deepEqual(again.movies, first.movies);

    const unavailable = await enrichTmdb(films, { path, token, now: new Date('2027-02-01'),
      fetch: async () => new Response(null, { status: 503 }) });
    assert.equal(unavailable.report.status, 'partial');
    assert.equal(unavailable.report.matched, 1);
    assert.equal(unavailable.movies[0].synopsis, matched.synopsis);
    assert.deepEqual(unavailable.movies[0].tmdbVideos, matched.tmdbVideos);
    assert.equal(unavailable.report.ambiguous, 1);
    assert.equal(unavailable.report.unmatched, 1);

    const partialDetails = await enrichTmdb([base], { path, token, now: new Date('2027-02-01'),
      fetch: async () => Response.json({ ...pt, overview: 'Sinopse atualizada sem a lista de vídeos' }) });
    assert.deepEqual(partialDetails.report.requests, { search: 0, details: 1 });
    assert.equal(partialDetails.movies[0].synopsis, 'Sinopse atualizada sem a lista de vídeos');
    assert.deepEqual(partialDetails.movies[0].tmdbVideos, matched.tmdbVideos);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('preenche uma vez a lista de vídeos no cache antigo sem revisar o filme já identificado', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'recine-tmdb-videos-'));
  try {
    const path = join(dir, 'tmdb.json');
    const movie = { ...base, tmdbId: 90 };
    const prior = { checkedAt: when.toISOString(), status: 'matched', fingerprint: 'anterior',
      data: { tmdbId: 90, synopsis: 'Sinopse preservada' } };
    await writeFile(path, JSON.stringify({ version: 1, entries: { [movie.id]: prior } }));
    const options = { path, token: 'test', now: when, preserveMatched: true, fetch: async (url: URL | RequestInfo) => {
      assert.equal(new URL(String(url)).pathname, '/3/movie/90');
      return Response.json({ ...pt, overview: 'Outra sinopse', videos: { results: [] } });
    } };
    const first = await enrichTmdb([movie], options);
    assert.deepEqual(first.report.requests, { search: 0, details: 1 });
    assert.deepEqual(first.movies[0].tmdbVideos, []);
    assert.equal(first.movies[0].synopsis, prior.data.synopsis);

    const again = await enrichTmdb([movie], options);
    assert.deepEqual(again.report.requests, { search: 0, details: 0 });
    assert.deepEqual(again.movies, first.movies);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('pareamentos persistentes preservam IDs de sessão, registram divergências e mantêm a URL antiga como alias', () => {
  const reference = new URL('../../fixtures/catalogo/antes-da-deduplicacao/', import.meta.url);
  return Promise.all(['filmes', 'cinemas', 'sessoes', 'atualizacao'].map(name => readFile(new URL(name + '.json', reference), 'utf8')))
    .then(data => {
      const [movies, cinemas, sessions, update] = data.map(value => JSON.parse(value)) as [
        Schedule['movies'], Schedule['cinemas'], Schedule['sessions'], Schedule['update']];
      const merged = reconcileMovies(movies, sessions, new Set(movies.map(movie => movie.id)));
      assert.equal(merged.movies.length, 82);
      assert.equal(merged.sessions.length, 1812);
      assert.equal(merged.conflicts.length, 3);
      assert.equal(merged.merged, 2);
      for (const [ingresso, velox] of [['31537', '90062'], ['25347', '90060']]) {
        const local = movies.find(movie => movie.externalIds.ingresso === ingresso)!;
        const alternate = movies.find(movie => movie.externalIds.velox === velox)!;
        const canonical = merged.movies.find(movie => movie.id === local.id)!;
        assert.equal(canonical.externalIds.velox, velox);
        assert.deepEqual(canonical.aliasIds, [alternate.id]);
        const related = new Set(sessions.filter(row => row.movieId === alternate.id).map(row => row.id));
        assert.ok(related.size);
        assert.ok(merged.sessions.filter(row => related.has(row.id)).every(row => row.movieId === local.id));
      }
      const { movies: films, sessions: shows, excludedEvents } = catalogFromSnapshot({ ...merged, cinemas, update });
      assert.equal(films.length, 80);
      assert.equal(shows.length, 1801);
      assert.deepEqual(excludedEvents.map(event => event.externalIds.ingresso).sort(), ['32896', '34380']);
      assert.ok(films.some(movie => movie.title.startsWith('Behemoth')));
      assert.ok(films.some(movie => movie.title.startsWith('Shrek') && movie.isRerelease));
      assert.ok(films.some(movie => movie.title.startsWith('One Piece') && !movie.isRerelease));
      const previous = new Map(sessions.map(row => [row.id, row]));
      for (const { movieId: _movieId, ...row } of shows) {
        const { movieId: _previousId, ...original } = previous.get(row.id) as Session;
        assert.deepEqual(row, original);
      }
    });
});

test('TMDB permite reconciliar traduções diferentes pelo mesmo ID, mas mantém IDs TMDB conflitantes separados', () => {
  const a = { ...base, tmdbId: 90 };
  const b: Movie = { id: 'velox-mar', title: 'A Canção das Ondas', genres: [], externalIds: { velox: '50' }, tmdbId: 90 };
  assert.equal(reconcileMovies([a, b], []).movies.length, 1);
  assert.equal(reconcileMovies([a, { ...b, title: base.title, tmdbId: 92 }], []).movies.length, 2);
  assert.equal(reconcileMovies([a, { ...b, title: 'Vento do Mar (Versão Estendida)' }], []).movies.length, 2);
});

test('busca normaliza versões e preserva títulos de sequelas', () => {
  for (const variant of ['Versão Estendida', 'Versão Restaurada em 4K', 'Black & White', 'Relançamento', '4K Restoration']) {
    assert.equal(titleForTmdbSearch('Horizonte 2 (' + variant + ')'), 'Horizonte 2');
  }
  assert.equal(titleForTmdbSearch('Godzilla Minus Zero/ C'), 'Godzilla Minus Zero');
});

test('aceita uma tradução confirmada pela estreia brasileira e pelos créditos apesar da divergência de ano e duração', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'recine-tmdb-'));
  try {
    const film: Movie = { ...base, title: 'Mar Aberto (Versão Restaurada em 4K)', originalTitle: undefined, releaseYear: 2026,
      isRerelease: true, productionCountries: ['BR'], identityCredits: { directors: ['Célia Luz'], cast: ['Ana Dias'] } };
    const candidates = [
      { id: 11, title: 'O Mar Aberto', original_title: 'The Open Sea', release_date: '2026-12-01' },
      { id: 12, title: 'Pleine mer', original_title: 'Pleine mer', release_date: '1984-02-01' },
    ];
    const calls: string[] = [];
    const fetch: typeof globalThis.fetch = async input => {
      const url = new URL(String(input));
      calls.push(url.pathname);
      if (url.pathname.endsWith('/search/movie')) {
        assert.equal(url.searchParams.get('query'), 'Mar Aberto');
        return Response.json({ results: candidates, total_pages: 1 });
      }
      if (url.pathname.endsWith('/11')) return Response.json({ ...candidates[0], runtime: 101 });
      return Response.json({
        ...candidates[1], runtime: 126, production_countries: [{ iso_3166_1: 'BR' }],
        translations: { translations: [{ iso_639_1: 'pt', iso_3166_1: 'BR', data: { title: 'Mar Aberto' } }] },
        release_dates: { results: [{ iso_3166_1: 'FR', release_dates: [{ type: 3, release_date: '1984-02-01T00:00:00Z' }] },
          { iso_3166_1: 'BR', release_dates: [{ type: 3, release_date: '2026-12-01T00:00:00Z' }] }] },
        credits: { crew: [{ name: 'Célia Luz', job: 'Director' }], cast: [{ name: 'Ana Dias' }] },
      });
    };
    const path = join(dir, 'tmdb.json');
    const result = await enrichTmdb([film], { path, token: 'test', now: when, fetch });
    assert.equal(result.movies[0].tmdbId, 12);
    assert.equal(result.movies[0].title, film.title);
    assert.equal(result.movies[0].durationMinutes, 101);
    assert.equal(result.movies[0].tmdbInternationalReleaseDate, '1984-02-01');
    assert.equal(result.movies[0].tmdbBrazilianReleaseDate, '2026-12-01');
    assert.deepEqual(calls, ['/3/search/movie', '/3/movie/11', '/3/movie/12']);
    const evidence = JSON.parse(await readFile(path, 'utf8')).entries[film.id].evidence;
    assert.ok(evidence.find((row: { id: number }) => row.id === 12).reasons.includes('Direção coincide'));
    const closeTitle = candidateScore(film, { id: 999, title: 'Mar Aberto 2', originalTitle: 'Mar Aberto 2' });
    assert.equal(closeTitle.exact, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('One Piece preserva o pacote mesmo quando a busca retorna uma obra individual', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'recine-tmdb-'));
  try {
    const film: Movie = { ...base, externalIds: { ingresso: '34531' }, title: 'One Piece: Aventura Em Dobro',
      originalTitle: 'One Piece: Double Adventure', isRerelease: undefined };
    const path = join(dir, 'tmdb.json');
    const fetch: typeof globalThis.fetch = async input => {
      assert.equal(new URL(String(input)).pathname, '/3/search/movie');
      return Response.json({ results: [{ id: 27, title: 'One Piece', original_title: 'One Piece' }], total_pages: 1 });
    };
    const result = await enrichTmdb([film], { path, token: 'test', now: when, fetch });
    assert.equal(result.movies[0].tmdbId, undefined);
    assert.equal(result.movies[0].specialScreening, 'compilation');
    assert.equal(result.movies[0].poster, film.poster);
    assert.equal(result.report.special, 1);
    assert.equal(result.report.review[0].evidence?.[0].decision, 'rejected');
    const cached = await enrichTmdb([film], { path, token: 'test', now: when,
      fetch: async () => { throw new Error('Cache deveria evitar a consulta'); } });
    assert.equal(cached.report.cached, 1);
    assert.deepEqual(cached.report.requests, { search: 0, details: 0 });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('exclusão preserva filmes-concerto e documentários, e continua reconhecendo os espetáculos verificados', () => {
  assert.equal(eventReason(['Documentário', 'Musical'], 'Filme', ['Show Musical'], 'Em concerto'), undefined);
  assert.equal(eventReason(['Filme-concerto'], 'Filme', ['Concerto ao vivo', 'Live Viewing'], 'A banda em concerto'), undefined);
  assert.equal(eventReason(['Música'], 'Filme', ['Show Musical'], 'Um espetáculo filmado'), undefined);
  assert.match(eventReason(['Show Musical'], 'Filme', [], 'Live Viewing') ?? '', /Transmissão/);
  for (const id of ['34380', '32896']) assert.ok(eventReason([], 'Filme', [], '', { ingresso: id }));
});
