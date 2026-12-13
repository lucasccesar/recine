import { Movie, Session, UpdateMetadata } from '../models/schedule';

export type SortOrder = 'titulo' | 'lancamento';
export interface SessionFilters {
  cinemaId?: string;
  language?: string;
  format?: string;
}
export interface MovieFilters extends SessionFilters {
  query?: string;
  genre?: string;
  sort?: SortOrder;
  descending?: boolean;
}
export interface MovieResult { movie: Movie; sessions: Session[]; cinemaIds: string[] }
export type SessionState = 'available' | 'presale' | 'unavailable' | 'started' | 'ended' | 'unknown';

const collator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const startTime = (session: Session) => Date.parse(session.startsAt);
const HALF_DAY_MS = 12 * 60 * 60 * 1000;

export function groupBy<K, V>(items: readonly V[], key: (item: V) => K): Map<K, V[]> {
  return items.reduce((groups, item) => {
    const id = key(item);
    const group = groups.get(id);
    if (group) group.push(item);
    else groups.set(id, [item]);
    return groups;
  }, new Map<K, V[]>());
}

export function timeOrder(sessions: readonly Session[]): Session[] {
  return [...sessions].sort((a, b) => startTime(a) - startTime(b) || a.id.localeCompare(b.id));
}

export function sessionState(session: Session, now: number, durationMinutes?: number): SessionState {
  const start = startTime(session);
  if (session.status === 'encerrada' || (durationMinutes && now >= start + durationMinutes * 60_000)) return 'ended';
  if (start <= now || session.status === 'iniciada') return 'started';
  if (session.status === 'indisponivel') return 'unavailable';
  if (session.status === 'pre-venda' || session.preSale) return 'presale';
  return session.status === 'disponivel' ? 'available' : 'unknown';
}

export function filterSessions(sessions: readonly Session[], filters: SessionFilters): Session[] {
  return sessions.filter(session => {
    if (filters.cinemaId && session.cinemaId !== filters.cinemaId) return false;
    if (filters.language && session.language !== filters.language) return false;
    if (filters.format && session.format !== filters.format && !session.formats?.some(format => format === filters.format)) return false;
    return true;
  });
}

function normalize(value: string): string {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();
}

export function movieResults(
  movies: readonly Movie[], sessions: readonly Session[], filters: MovieFilters,
): MovieResult[] {
  const byMovie = groupBy(filterSessions(sessions, filters), row => row.movieId);
  const query = normalize(filters.query ?? '');
  const results: MovieResult[] = [];
  for (const movie of movies) {
    const shows = byMovie.get(movie.id) ?? [];
    if (!shows.length || (filters.genre && !movie.genres.includes(filters.genre))) continue;
    if (query && ![movie.title, movie.originalTitle, movie.tmdbOriginalTitle].some(title => title && normalize(title).includes(query))) continue;
    results.push({ movie, sessions: shows, cinemaIds: [...new Set(shows.map(show => show.cinemaId))] });
  }
  const direction = filters.descending ? -1 : 1;
  return results.sort((a, b) => {
    if (filters.sort === 'lancamento') {
      const first = releaseDateForSort(a.movie);
      const second = releaseDateForSort(b.movie);
      if (first && !second) return -1;
      if (second && !first) return 1;
      if (first && second && first !== second) return direction * first.localeCompare(second);
    }
    return direction * collator.compare(a.movie.title, b.movie.title);
  });
}

function releaseDateForSort(movie: Movie): string | undefined {
  return movie.releaseDate ?? movie.tmdbBrazilianReleaseDate ?? movie.tmdbOriginalReleaseDate
    ?? movie.tmdbInternationalReleaseDate ?? (movie.releaseYear ?? movie.originalReleaseYear)?.toString();
}

export function futureFilmSessions(sessions: readonly Session[], now: number): Session[] {
  return timeOrder(sessions.filter(session => startTime(session) > now
    && session.status !== 'encerrada' && session.status !== 'iniciada'
    && (session.bookingUrl || session.status !== undefined || session.preSale)));
}

export function posterCandidates(movie: Movie): string[] {
  return [...new Set([movie.tmdbPosterUrl, movie.tmdbFallbackPosterUrl, movie.providerPosterUrl, movie.poster])]
    .filter(candidate => candidate !== undefined);
}

export function filmLinks(movie: Movie): { imdb?: string; letterboxd?: string } {
  return {
    imdb: movie.imdbId && /^tt\d{7,}$/.test(movie.imdbId) ? 'https://www.imdb.com/title/' + movie.imdbId + '/' : undefined,
    letterboxd: movie.tmdbId && Number.isSafeInteger(movie.tmdbId) && movie.tmdbId > 0
      ? 'https://letterboxd.com/tmdb/' + movie.tmdbId + '/' : undefined,
  };
}

export function upcomingSessions(sessions: readonly Session[], now: number): Session[] {
  return timeOrder(sessions.filter(session => {
    const state = sessionState(session, now);
    return state === 'presale' || state === 'available' || state === 'unknown'
      || (state === 'unavailable' && session.preSale === true);
  }));
}

export function updateState(update: UpdateMetadata, now: number, day: string) {
  return {
    stale: now - Date.parse(update.updatedAt) >= HALF_DAY_MS || day > update.coverage.end,
    affectedSources: (['ingresso', 'velox'] as const).filter(source => {
      const info = update.sources[source];
      return info.status !== 'ok' || Boolean(info.updatedAt && now - Date.parse(info.updatedAt) >= HALF_DAY_MS);
    }),
  };
}
