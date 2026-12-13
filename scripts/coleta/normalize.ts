import type { Movie, Schedule, ScheduleSource, Session } from '../../src/app/core/models/schedule.ts';
import { normalizeText, stableId, type Showing } from './common.ts';
import { eventReason, movieConflicts, reconcileMovies } from './catalog.ts';
import type { ExcludedEvent } from '../../src/app/core/models/schedule.ts';

type Candidate = Omit<Movie, 'id'> & { previousId?: string };
const sources = ['ingresso', 'velox'] as const;
const keyFor = (source: ScheduleSource, external: string) => source + ':' + external;

function combine(first: Candidate, second?: Candidate): Candidate {
  if (!second) return first;
  const present = Object.fromEntries(Object.entries(first).filter(([, value]) => value !== undefined));
  return {
    ...second, ...present,
    title: first.title,
    previousId: first.previousId ?? second.previousId,
    externalIds: { ...second.externalIds, ...first.externalIds },
    isRerelease: first.isRerelease || second.isRerelease || undefined,
    providerPosterUrl: first.providerPosterUrl ?? first.poster ?? second.providerPosterUrl ?? second.poster,
    genres: [...new Map([...second.genres, ...first.genres].map(genre => [normalizeText(genre), genre])).values()],
  };
}

export function normalizeCatalog(fresh: Showing[], previous?: Pick<Schedule, 'movies'>, retained: readonly Session[] = []) {
  const known = new Map<string, Candidate>();
  const previousMap = new Map<string, Candidate>();
  for (const { id, ...movie } of previous?.movies ?? []) {
    const item = { ...movie, previousId: id };
    previousMap.set(id, item);
    for (const source of sources) {
      const external = movie.externalIds[source];
      if (external) known.set(keyFor(source, external), item);
    }
  }

  const films = new Map<string, Candidate>();
  const observed = new Map<string, Candidate>();
  const excludedEvents = new Map<string, ExcludedEvent>();
  for (const { film, session } of fresh) {
    const reason = film.exclusionReason ?? eventReason(film.genres, undefined, [], film.title, { [session.source]: film.externalId });
    if (!reason) continue;
    const key = keyFor(session.source, film.externalId);
    const exclusion = excludedEvents.get(key) ?? {
      title: film.title, externalIds: { [session.source]: film.externalId }, reason, sessions: 0,
    };
    exclusion.sessions++;
    excludedEvents.set(key, exclusion);
  }

  for (const { film, session } of fresh) {
    const { externalId, exclusionReason, ...metadata } = film;
    const key = keyFor(session.source, externalId);
    if (excludedEvents.has(key)) continue;
    const externalIds = { [session.source]: externalId };
    const record = { ...metadata, providerPosterUrl: metadata.poster, externalIds };
    observed.set(key, combine(record, observed.get(key)));
    films.set(key, combine(record, films.get(key) ?? known.get(key)));
  }

  for (const session of retained) {
    const candidate = previousMap.get(session.movieId);
    if (!candidate) throw new Error('Sessão anterior sem filme: ' + session.id);
    const external = candidate.externalIds[session.source];
    if (!external) throw new Error('Sessão anterior sem ID de filme do fornecedor: ' + session.id);
    const key = keyFor(session.source, external);
    if (excludedEvents.has(key)) continue;
    if (!films.has(key)) films.set(key, candidate);
  }

  const groups = new Map<string, Candidate>();
  for (const [key, candidate] of films) {
    const group = candidate.previousId ?? key;
    groups.set(group, combine(groups.get(group) ?? candidate, candidate));
  }

  const movies: Movie[] = [];
  const movieIds = new Map<string, string>();
  for (const { previousId, ...movie } of groups.values()) {
    const source = movie.externalIds.ingresso ? 'ingresso' : 'velox';
    const id = previousId ?? stableId('filme-' + source, movie.externalIds[source]!);
    movies.push({ id, ...movie });
    for (const provider of sources) {
      const external = movie.externalIds[provider];
      if (external) movieIds.set(keyFor(provider, external), id);
    }
  }

  const sessions = new Map<string, Session>();
  let duplicateSessions = 0;
  function add(session: Session): void {
    const recorded = sessions.get(session.id);
    if (recorded) {
      if (recorded.movieId !== session.movieId || recorded.cinemaId !== session.cinemaId
        || Date.parse(recorded.startsAt) !== Date.parse(session.startsAt) || recorded.auditorium !== session.auditorium
        || (recorded.externalId && session.externalId && recorded.externalId !== session.externalId)) {
        throw new Error('Sessões distintas com o mesmo ID interno: ' + session.id);
      }
      duplicateSessions++;
      return;
    }
    sessions.set(session.id, session);
  }

  for (const { film, session } of fresh) {
    const key = keyFor(session.source, film.externalId);
    if (excludedEvents.has(key)) continue;
    const movieId = movieIds.get(key);
    if (!movieId) throw new Error('Sessão sem filme correspondente: ' + session.id);
    add({ ...session, movieId });
  }
  for (const session of retained) {
    const external = previousMap.get(session.movieId)?.externalIds[session.source];
    if (external && excludedEvents.has(keyFor(session.source, external))) continue;
    const movieId = external && movieIds.get(keyFor(session.source, external));
    if (!movieId) throw new Error('Sessão anterior sem filme correspondente: ' + session.id);
    add({ ...session, movieId });
  }

  const referenced = new Set([...sessions.values()].map(session => session.movieId));
  const normalized = reconcileMovies(movies.filter(movie => referenced.has(movie.id)),
    [...sessions.values()], new Set(previousMap.keys()));
  const scheduledMovies = normalized.movies;
  const conflicts = scheduledMovies.flatMap(movie => {
    const a = movie.externalIds.ingresso && observed.get(keyFor('ingresso', movie.externalIds.ingresso));
    const b = movie.externalIds.velox && observed.get(keyFor('velox', movie.externalIds.velox));
    return a && b ? movieConflicts(movie.id, { id: movie.id, ...a }, { id: movie.id, ...b }) : [];
  });
  return {
    movies: scheduledMovies.sort((a, b) => a.id.localeCompare(b.id)),
    sessions: normalized.sessions.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id)),
    duplicateFilms: scheduledMovies.filter(movie => movie.externalIds.ingresso && movie.externalIds.velox).length,
    duplicateSessions,
    conflicts,
    excludedEvents: [...excludedEvents.values()],
  };
}
