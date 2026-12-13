import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { YOUTUBE_VIDEO_KEY, type Movie, type TmdbCandidateReview, type TmdbReport } from '../../src/app/core/models/schedule.ts';
import { dateKey, datePart, optionalText, stableId } from './common.ts';
import { matchingOverride } from './catalog.ts';
import { specialScreenings, tmdbLinks } from './movie-links.ts';
import { byScore, candidateScore, reviewCandidate, titleForTmdbSearch, tmdbTitleKey, type TmdbIdentity } from './tmdb-matching.ts';

const positive = z.number().int().positive();
const imdb = z.string().regex(/^tt\d{7,}$/);
const country = z.string().regex(/^[A-Z]{2}$/);
const imagePath = /^\/[\w.-]+\.(?:jpe?g|png|webp)$/i;
const image = (size: string, path?: string) => path && imagePath.test(path)
  ? 'https://image.tmdb.org/t/p/' + size + path : undefined;
const imageSchema = z.object({ file_path: z.string(), iso_639_1: z.string().nullish(),
  vote_average: z.number().optional() });
const searchMovie = z.object({
  id: positive, title: z.string(), original_title: z.string(), release_date: optionalText,
});
const details = searchMovie.extend({
  imdb_id: optionalText, original_language: optionalText, overview: optionalText,
  backdrop_path: optionalText, poster_path: optionalText, runtime: z.number().int().nonnegative().nullish(),
  vote_average: z.number().min(0).max(10).nullish(), vote_count: z.number().int().nonnegative().nullish(),
  production_countries: z.array(z.object({ iso_3166_1: country })).nullish(),
  external_ids: z.object({ imdb_id: optionalText }).nullish(),
  images: z.object({ posters: z.array(imageSchema).optional(), backdrops: z.array(imageSchema).optional() }).nullish(),
  videos: z.object({ results: z.array(z.object({
    site: z.string(), key: z.string(), type: z.string(), name: optionalText, official: z.boolean().nullish(),
    iso_639_1: optionalText, iso_3166_1: optionalText, published_at: optionalText,
  })) }).nullish(),
  translations: z.object({ translations: z.array(z.object({
    iso_639_1: z.string(), iso_3166_1: z.string(), data: z.object({ overview: optionalText, title: optionalText }),
  })) }).nullish(),
  alternative_titles: z.object({ titles: z.array(z.object({ title: optionalText })) }).nullish(),
  release_dates: z.object({ results: z.array(z.object({
    iso_3166_1: country, release_dates: z.array(z.object({ release_date: optionalText, type: z.number() })),
  })) }).nullish(),
  credits: z.object({
    cast: z.array(z.object({ name: optionalText })).optional(),
    crew: z.array(z.object({ name: optionalText, job: optionalText })).optional(),
  }).nullish(),
});
const https = z.url().refine(value => value.startsWith('https://'));
const videoList = z.array(z.object({
  key: z.string().regex(YOUTUBE_VIDEO_KEY), name: z.string().min(1), type: z.string().min(1),
  official: z.boolean().optional(), language: z.string().min(1).optional(), publishedAt: z.iso.datetime().optional(),
}));
const metadataSchema = z.object({
  tmdbId: positive, imdbId: imdb.optional(), synopsis: z.string().min(1).optional(),
  tmdbOriginalTitle: z.string().min(1).optional(), originalReleaseYear: positive.optional(),
  tmdbOriginalReleaseDate: dateKey.optional(), tmdbInternationalReleaseDate: dateKey.optional(), tmdbBrazilianReleaseDate: dateKey.optional(),
  backdrop: https.optional(), tmdbPosterUrl: https.optional(), tmdbFallbackPosterUrl: https.optional(), trailerUrl: https.optional(),
  tmdbVideos: videoList.optional(),
  score: z.number().min(0).max(10).optional(), voteCount: z.number().int().nonnegative().optional(),
  durationMinutes: positive.optional(), productionCountries: z.array(country).optional(),
});
type Metadata = z.infer<typeof metadataSchema>;
type Candidate = z.output<typeof searchMovie>;
const candidateReviewSchema = z.object({
  id: positive, title: z.string(), originalTitle: z.string(), year: positive.optional(),
  durationMinutes: positive.optional(), internationalReleaseDate: dateKey.optional(), brazilianReleaseDate: dateKey.optional(),
  score: z.number(), decision: z.enum(['accepted', 'rejected']), reasons: z.array(z.string()),
});
const memo = { checkedAt: z.iso.datetime(), fingerprint: z.string() };
const entrySchema = z.discriminatedUnion('status', [
  z.object({ ...memo, status: z.literal('matched'), data: metadataSchema, evidence: z.array(candidateReviewSchema).optional(),
    previousCandidates: z.array(positive).optional() }),
  z.object({ ...memo, status: z.enum(['ambiguous', 'unmatched', 'special']), candidates: z.array(positive),
    evidence: z.array(candidateReviewSchema).optional() }),
]);
const cacheSchema = z.object({ version: z.literal(1), entries: z.record(z.string(), entrySchema) });
export const parseTmdbCache = (value: unknown) => cacheSchema.parse(value);
type Cache = z.infer<typeof cacheSchema>;
type Entry = z.infer<typeof entrySchema>;
const day = 86_400_000;
type Match = { id?: number; candidates: number[]; evidence: TmdbCandidateReview[] };
class TmdbIdentityError extends Error {}
function identity(raw: z.output<typeof details> | Candidate): TmdbIdentity {
  const full = raw as z.output<typeof details>;
  const regional = full.release_dates?.results.flatMap(row => row.release_dates.flatMap(release => {
    const date = datePart(release.release_date);
    return date && [1, 2, 3].includes(release.type) ? [{ country: row.iso_3166_1, date, type: release.type }] : [];
  })) ?? [];
  const brazil = regional.filter(row => row.country === 'BR');
  // Use the nationwide theatrical date when available. Festivals/limited dates remain evidence.
  const brazilianReleaseDate = [3, 2].flatMap(type => brazil.filter(row => row.type === type).map(row => row.date).sort())[0];
  return {
    id: raw.id, title: raw.title, originalTitle: raw.original_title, originalReleaseDate: datePart(raw.release_date),
    internationalReleaseDate: regional.filter(row => row.country !== 'BR').map(row => row.date).sort()[0],
    brazilianReleaseDate, brazilianDates: brazil.map(row => row.date), durationMinutes: full.runtime || undefined,
    countries: full.production_countries?.map(row => row.iso_3166_1),
    alternatives: [...full.alternative_titles?.titles.map(row => row.title) ?? [],
      ...full.translations?.translations.map(row => row.data.title) ?? []].filter(title => title !== undefined),
    directors: full.credits?.crew?.filter(row => row.job === 'Director').flatMap(row => row.name ? [row.name] : []),
    cast: full.credits?.cast?.slice(0, 20).flatMap(row => row.name ? [row.name] : []),
  };
}

function mediaData(raw: z.output<typeof details>, work: TmdbIdentity): Metadata {
  const posters = raw.images?.posters?.filter(row => imagePath.test(row.file_path)) ?? [];
  const best = (language: string | null | undefined) => posters.filter(row => row.iso_639_1 === language
    || (language === null && !row.iso_639_1)).sort((a, b) => (b.vote_average ?? 0) - (a.vote_average ?? 0))[0]?.file_path;
  const fallbackPoster = best(raw.original_language) ?? raw.poster_path ?? best(null);
  const ptPoster = best('pt');
  const videos = raw.videos?.results.filter(video => video.site.toLowerCase() === 'youtube'
    && YOUTUBE_VIDEO_KEY.test(video.key) && video.type.trim()) ?? [];
  const weightVideo = (video: typeof videos[number]) => (video.type === 'Trailer' ? 16 : 0)
    + (video.iso_639_1 === 'pt' ? video.iso_3166_1 === 'BR' ? 8 : 6
      : video.iso_639_1 && video.iso_639_1 === raw.original_language ? 4 : 0) + (video.official ? 1 : 0);
  videos.sort((a, b) => weightVideo(b) - weightVideo(a));
  const byKey = new Map<string, typeof videos[number]>();
  for (const video of videos) if (!byKey.has(video.key)) byKey.set(video.key, video);
  const tmdbVideos = [...byKey.values()].map(video => {
    const publishedAt = Date.parse(video.published_at ?? '');
    return {
      key: video.key, name: video.name ?? video.type.trim(), type: video.type.trim(),
      ...(video.official != null && { official: video.official }),
      ...(video.iso_639_1 && { language: video.iso_639_1 }),
      ...(Number.isFinite(publishedAt) && { publishedAt: new Date(publishedAt).toISOString() }),
    };
  });
  const trailer = tmdbVideos.find(video => video.type === 'Trailer');
  const translation = raw.translations?.translations;
  const synopsis = translation?.find(row => row.iso_639_1 === 'pt' && row.iso_3166_1 === 'BR' && row.data.overview)?.data.overview
    ?? translation?.find(row => row.iso_639_1 === 'pt' && row.data.overview)?.data.overview ?? raw.overview;
  const imdbId = imdb.safeParse(raw.imdb_id).data ?? imdb.safeParse(raw.external_ids?.imdb_id).data;
  return {
    tmdbId: raw.id, imdbId, synopsis, tmdbOriginalTitle: raw.original_title.trim() || undefined,
    originalReleaseYear: work.originalReleaseDate ? Number(work.originalReleaseDate.slice(0, 4)) : undefined,
    tmdbOriginalReleaseDate: work.originalReleaseDate, tmdbInternationalReleaseDate: work.internationalReleaseDate,
    tmdbBrazilianReleaseDate: work.brazilianReleaseDate,
    backdrop: image('w1280', raw.backdrop_path ?? raw.images?.backdrops?.[0]?.file_path),
    tmdbPosterUrl: image('w500', ptPoster ?? fallbackPoster),
    tmdbFallbackPosterUrl: ptPoster && ptPoster !== fallbackPoster ? image('w500', fallbackPoster) : undefined,
    trailerUrl: trailer ? 'https://www.youtube.com/watch?v=' + trailer.key : undefined,
    tmdbVideos: raw.videos ? tmdbVideos : undefined,
    durationMinutes: raw.runtime || undefined, productionCountries: raw.production_countries?.length
      ? [...new Set(raw.production_countries.map(row => row.iso_3166_1))] : undefined,
    score: raw.vote_count && raw.vote_average != null ? raw.vote_average : undefined,
    voteCount: raw.vote_count ?? undefined,
  };
}

function enrich(movie: Movie, data: Metadata): Movie {
  return {
    ...movie, tmdbId: data.tmdbId, imdbId: data.imdbId ?? movie.imdbId,
    tmdbOriginalTitle: data.tmdbOriginalTitle ?? movie.tmdbOriginalTitle,
    originalTitle: movie.originalTitle ?? data.tmdbOriginalTitle,
    synopsis: data.synopsis ?? movie.synopsis,
    originalReleaseYear: data.originalReleaseYear ?? movie.originalReleaseYear,
    tmdbOriginalReleaseDate: data.tmdbOriginalReleaseDate ?? movie.tmdbOriginalReleaseDate,
    tmdbInternationalReleaseDate: data.tmdbInternationalReleaseDate ?? movie.tmdbInternationalReleaseDate,
    tmdbBrazilianReleaseDate: data.tmdbBrazilianReleaseDate ?? movie.tmdbBrazilianReleaseDate,
    providerPosterUrl: movie.providerPosterUrl ?? movie.poster,
    tmdbPosterUrl: data.tmdbPosterUrl ?? movie.tmdbPosterUrl,
    tmdbFallbackPosterUrl: data.tmdbFallbackPosterUrl ?? movie.tmdbFallbackPosterUrl,
    backdrop: movie.backdrop ?? data.backdrop,
    trailerUrl: movie.trailerUrl ?? data.trailerUrl,
    tmdbVideos: data.tmdbVideos ?? movie.tmdbVideos,
    score: data.score ?? movie.score, voteCount: data.voteCount ?? movie.voteCount,
    durationMinutes: movie.durationMinutes ?? data.durationMinutes,
    productionCountries: data.productionCountries ?? movie.productionCountries,
    isNational: data.productionCountries ? data.productionCountries.includes('BR') : movie.isNational,
  };
}

class TmdbHttpError extends Error {
  readonly status: number;
  constructor(status: number) {
    super('TMDB HTTP ' + status);
    this.status = status;
  }
}

type Options = { path: string; token?: string; now?: Date; fetch?: typeof globalThis.fetch; preserveMatched?: boolean };

export async function enrichTmdb(movies: readonly Movie[], options: Options) {
  const { path, token, now = new Date(), fetch = globalThis.fetch } = options;
  const report: TmdbReport = {
    status: token ? 'ok' : 'offline', requests: { search: 0, details: 0 }, matched: 0, ambiguous: 0,
    unmatched: 0, unchecked: 0, special: 0, cached: 0, filled: {}, errors: [], review: [],
  };
  let cache: Cache = { version: 1, entries: {} };
  try {
    cache = cacheSchema.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      report.errors.push('Cache TMDB ilegível. A programação foi preservada.');
      report.status = 'partial';
      // Preserve the file for recovery.
      report.unchecked = movies.filter(movie => !movie.tmdbId).length;
      report.matched = movies.length - report.unchecked;
      return { movies: [...movies], report };
    }
  }

  let changed = false;
  let suspended = false;
  let failures = 0;

  async function request(endpoint: string, kind: 'search' | 'details', query: Record<string, string>) {
    const url = new URL('https://api.themoviedb.org/3/' + endpoint);
    url.search = new URLSearchParams({ language: 'pt-BR', ...query }).toString();
    report.requests[kind]++;
    let response: Response;
    try {
      response = await fetch(url, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
        credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(12_000) });
    } catch {
      throw new Error('Falha de rede ou timeout no TMDB');
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new TmdbHttpError(response.status);
    }
    try { return await response.json() as unknown; } catch { throw new Error('Resposta JSON inválida do TMDB'); }
  }

  const searchResponse = z.object({ results: z.array(searchMovie), total_pages: z.number().int().nonnegative().optional() });
  const searches = new Map<string, Promise<z.output<typeof searchResponse>>>();
  function search(query: string, page = 1) {
    const key = tmdbTitleKey(query) + ':' + page;
    let result = searches.get(key);
    if (!result) {
      result = request('search/movie', 'search', { query, include_adult: 'false', page: String(page) })
        .then(value => searchResponse.parse(value));
      searches.set(key, result);
    }
    return result;
  }

  const requestedDetails = new Map<number, Promise<{ work: TmdbIdentity; data: Metadata }>>();
  async function getDetails(id: number) {
    let result = requestedDetails.get(id);
    if (!result) {
      result = request('movie/' + id, 'details', {
        append_to_response: 'videos,images,external_ids,translations,alternative_titles,release_dates,credits',
        include_image_language: 'pt,en,es,fr,ja,ko,de,it,zh,sv,ru,da,no,hi,ar,tl,null',
        include_video_language: 'pt,en,null',
      }).then(value => {
        const parsed = details.parse(value);
        if (parsed.id !== id) throw new Error('ID divergente nos detalhes do TMDB');
        const work = identity(parsed);
        return { work, data: mediaData(parsed, work) };
      });
      requestedDetails.set(id, result);
    }
    return result;
  }

  function searchTitles(movie: Movie): string[] {
    const titles = [movie.title, movie.originalTitle ?? ''].map(titleForTmdbSearch).filter(Boolean);
    return [...new Map(titles.map(value => [tmdbTitleKey(value), value])).values()];
  }

  async function find(movie: Movie): Promise<Match> {
    const pool = new Map<number, Candidate>();
    const hinted = new Set<number>();
    let truncated = false;
    for (const title of searchTitles(movie)) {
      const page = await search(title);
      for (const candidate of page.results.slice(0, 2)) hinted.add(candidate.id);
      for (const candidate of page.results) pool.set(candidate.id, candidate);
      if ((page.total_pages ?? 0) > 1) {
        const second = await search(title, 2);
        for (const candidate of second.results) pool.set(candidate.id, candidate);
        truncated ||= (page.total_pages ?? 0) > 2;
      }
    }
    const initial = [...pool.values()].map(row => candidateScore(movie, identity(row))).sort(byScore);
    const primary = initial.filter(row => row.exact || row.articleMatch);
    const ranked: typeof initial = [];
    const [first, second] = primary;
    if (first?.exact && first.score >= 10 && (!second || first.score - second.score >= 4)
      && (!truncated || first.score >= 13)) {
      ranked.push(candidateScore(movie, (await getDetails(first.candidate.id)).work));
    }
    const provisional = ranked[0];
    const confident = provisional?.exact && provisional.score >= 10
      && (!second || provisional.score - second.score >= 3) && (!truncated || provisional.score >= 13);
    // When search titles don't settle the match, inspect translations, aliases and credits of the best candidates.
    if (!confident) {
      const shortlist = [...primary, ...initial.filter(row => !primary.includes(row) && hinted.has(row.candidate.id))].slice(0, 5);
      for (const row of shortlist) {
        if (row.candidate.id === provisional?.candidate.id) continue;
        ranked.push(candidateScore(movie, (await getDetails(row.candidate.id)).work));
      }
    }
    const candidates = ranked.sort(byScore);
    const [winner, next] = candidates.filter(row => row.exact);
    const accept = winner && winner.score >= 10
      && (!next || winner.score - next.score >= 3)
      && (!truncated || winner.score >= 13)
      && (confident || primary.length <= 5);
    const plausible = candidates.filter(row => row.exact || row.articleMatch);
    return {
      id: accept ? winner.candidate.id : undefined,
      candidates: accept ? [] : plausible.slice(0, 5).map(row => row.candidate.id),
      evidence: candidates.slice(0, 5).map(row => {
        const chosen = Boolean(accept && row === winner);
        const reason = chosen ? 'Título confirmado e vantagem suficiente sobre os demais candidatos'
          : !row.exact ? 'Sem confirmação exata por título ou tradução'
          : row.score < 10 ? 'Metadados insuficientes para confirmar a identidade'
          : 'Identidade inconclusiva diante das alternativas ou da cobertura da busca';
        return reviewCandidate(row, chosen, reason);
      }),
    };
  }

  function cacheEntry(movie: Movie): Entry | undefined {
    const keys = [movie.id, ...movie.aliasIds ?? []];
    return keys.map(key => cache.entries[key]).find(entry => entry?.status === 'matched')
      ?? keys.map(key => cache.entries[key]).find(Boolean);
  }

  async function resolve(movie: Movie): Promise<{ movie: Movie; entry?: Entry }> {
    const fingerprint = stableId('filme', '3', tmdbTitleKey(movie.title), tmdbTitleKey(movie.originalTitle),
      String(movie.originalReleaseYear ?? movie.releaseYear ?? ''), movie.releaseDate ?? '', String(movie.durationMinutes ?? ''),
      JSON.stringify(movie.identityCredits ?? {}), JSON.stringify(movie.productionCountries ?? []), String(Boolean(movie.isRerelease)));
    const explicit = matchingOverride(tmdbLinks, movie.externalIds);
    const special = matchingOverride(specialScreenings, movie.externalIds) || movie.specialScreening === 'compilation';
    const prior = cacheEntry(movie);
    let entry = prior;
    const knownId = explicit ?? movie.tmdbId ?? (entry?.status === 'matched' ? entry.data.tmdbId : undefined);
    const activeMissing = entry?.status === 'matched' && (!entry.data.synopsis || !entry.data.tmdbPosterUrl
      || !entry.data.productionCountries || !entry.data.tmdbOriginalTitle || !entry.data.originalReleaseYear
      || !(entry.data.backdrop || movie.backdrop) || !(entry.data.trailerUrl || movie.trailerUrl)
      || !(entry.data.durationMinutes || movie.durationMinutes));
    const maxAge = entry?.status === 'matched' ? (activeMissing ? 7 : 30) : 14;
    const compatible = entry?.status === 'matched' ? !special && entry.data.tmdbId === knownId
      : entry?.status === 'special' ? Boolean(special) : !special && !knownId && entry?.fingerprint === fingerprint;
    const needsVideos = entry?.status === 'matched' && entry.data.tmdbVideos === undefined;
    const fresh = entry && compatible && (entry.status === 'special' || (!needsVideos
      && ((options.preserveMatched && entry.status === 'matched') || +now - Date.parse(entry.checkedAt) < maxAge * day)));
    if (token && !suspended && !fresh) {
      try {
        const base = { checkedAt: now.toISOString(), fingerprint };
        if (special) {
          const results = await Promise.all(searchTitles(movie).map(title => search(title)));
          const candidates = [...new Map(results.flatMap(page => page.results).map(row => [row.id, identity(row)])).values()]
            .map(row => candidateScore(movie, row)).sort(byScore).slice(0, 5);
          entry = { ...base, status: 'special', candidates: candidates.map(row => row.candidate.id),
            evidence: candidates.map(row => reviewCandidate(row, false, 'Identificação individual não se aplica à sessão composta')) };
        } else {
          const result: Match = knownId ? { id: knownId, candidates: [], evidence: [] } : await find(movie);
          if (result.id) {
            const { data, work } = await getDetails(result.id);
            const older = entry?.status === 'matched' && entry.data.tmdbId === data.tmdbId ? entry : undefined;
            const corroboration = candidateScore(movie, work);
            if (explicit && !older && !corroboration.exact && !(corroboration.articleMatch && corroboration.score >= 8)) {
              throw new TmdbIdentityError('TMDB ' + explicit + ' sem confirmação para ' + movie.title);
            }
            const evidence = result.evidence.length ? result.evidence : explicit && !older
              ? [reviewCandidate(corroboration, true, 'Associação explícita validada nos detalhes oficiais do TMDB')]
              : older?.evidence;
            const backfillVideos = options.preserveMatched && older && needsVideos;
            entry = { ...base, checkedAt: backfillVideos ? older.checkedAt : base.checkedAt, status: 'matched', evidence,
              previousCandidates: older?.previousCandidates ?? (prior?.status === 'ambiguous' ? prior.candidates : undefined),
              data: backfillVideos ? { ...older.data, tmdbVideos: data.tmdbVideos }
                : { ...older?.data, ...Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined)),
                  tmdbId: data.tmdbId } };
          } else {
            entry = { ...base, status: result.candidates.length ? 'ambiguous' : 'unmatched',
              candidates: result.candidates, evidence: result.evidence };
          }
        }
        cache.entries[movie.id] = entry;
        changed = true;
      } catch (error) {
        if (!(error instanceof TmdbIdentityError)) failures++;
        const reason = error instanceof TmdbHttpError || error instanceof TmdbIdentityError ? error.message : error instanceof z.ZodError
          ? 'Resposta do TMDB fora do formato esperado' : 'Falha ao consultar o TMDB';
        if (!report.errors.includes(reason)) report.errors.push(reason);
        report.status = 'partial';
        if ((error instanceof TmdbHttpError && ([401, 403, 429].includes(error.status) || error.status >= 500)) || failures >= 3) {
          suspended = true;
        }
      }
    }
    if (entry && entry === prior && compatible) report.cached++;
    if (special) return { movie: { ...movie, specialScreening: 'compilation', tmdbId: undefined, imdbId: undefined,
      tmdbPosterUrl: undefined, tmdbFallbackPosterUrl: undefined, tmdbVideos: undefined }, entry: entry?.status === 'special' ? entry : undefined };
    if (entry?.status === 'matched' && entry.data.tmdbId === (explicit ?? movie.tmdbId ?? entry.data.tmdbId)) {
      return { movie: enrich(movie, entry.data), entry };
    }
    return { movie, entry: entry?.status === 'ambiguous' || entry?.status === 'unmatched' ? entry : undefined };
  }

  const result: Movie[] = [];
  for (let index = 0; index < movies.length; index += 3) {
    const batch = movies.slice(index, index + 3);
    const rows = await Promise.all(batch.map(resolve));
    for (let item = 0; item < rows.length; item++) {
      const { movie, entry } = rows[item];
      result.push(movie);
      if (movie.tmdbId) report.matched++;
      else if (movie.specialScreening === 'compilation') {
        report.special = (report.special ?? 0) + 1;
        report.review.push({ movieId: movie.id, title: movie.title, status: 'special',
          candidates: entry?.status === 'special' ? entry.candidates : [], evidence: entry?.evidence,
          reason: matchingOverride(specialScreenings, movie.externalIds) ?? 'Sessão composta sem associação individual' });
      }
      else if (entry?.status === 'ambiguous' || entry?.status === 'unmatched') {
        report[entry.status]++;
        report.review.push({ movieId: movie.id, title: movie.title, status: entry.status,
          candidates: entry.candidates, evidence: entry.evidence });
      } else report.unchecked++;
      for (const field of ['tmdbId', 'imdbId', 'synopsis', 'tmdbOriginalTitle', 'originalReleaseYear', 'backdrop',
        'tmdbPosterUrl', 'tmdbFallbackPosterUrl', 'trailerUrl', 'tmdbVideos', 'score', 'voteCount', 'durationMinutes', 'productionCountries'] as const) {
        if (batch[item][field] === undefined && movie[field] !== undefined) report.filled[field] = (report.filled[field] ?? 0) + 1;
      }
    }
  }
  if (changed) {
    try {
      await mkdir(dirname(path), { recursive: true });
      const temporary = path + '.' + randomUUID() + '.tmp';
      await writeFile(temporary, JSON.stringify(cache, null, 2) + '\n', { flag: 'wx' });
      await rename(temporary, path);
    } catch {
      report.status = 'partial';
      report.errors.push('Não foi possível atualizar o cache TMDB');
    }
  }
  return { movies: result, report };
}
