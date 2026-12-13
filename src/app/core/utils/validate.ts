import { Cinema, FORMATS, LANGUAGES, Movie, RATINGS, Schedule, Session, UpdateMetadata, YOUTUBE_VIDEO_KEY } from '../models/schedule';
import { isDateKey, recifeDate } from './dates';

type ObjectRecord = Record<string, unknown>;
const object = (value: unknown): value is ObjectRecord => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0;
const id = (value: unknown): value is string => text(value) && /^[a-z0-9][a-z0-9_-]*$/.test(value);
const source = (value: unknown) => value === 'ingresso' || value === 'velox';
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const positiveInteger = (value: unknown): value is number => finite(value) && Number.isInteger(value) && value > 0;
const date = (value: unknown): value is string => text(value) && isDateKey(value);
const instant = (value: unknown): value is string => text(value)
  && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)
  && isDateKey(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
const website = (value: unknown): value is string => {
  if (!text(value)) return false;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};
const media = (value: unknown): value is string => website(value)
  || (text(value) && /^(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(value));
const optional = (value: unknown, guard: (value: unknown) => boolean) => value === undefined || guard(value);
const nonnegativeInteger = (value: unknown) => value === 0 || positiveInteger(value);
const dates = (value: unknown) => Array.isArray(value) && value.every(date) && new Set(value).size === value.length;
const format = (value: unknown) => FORMATS.some(option => option === value);

function movieVideos(value: unknown): boolean {
  return Array.isArray(value) && value.every(video => object(video)
    && text(video['key']) && YOUTUBE_VIDEO_KEY.test(video['key'])
    && text(video['name']) && text(video['type'])
    && optional(video['official'], entry => typeof entry === 'boolean')
    && optional(video['language'], text) && optional(video['publishedAt'], instant))
    && new Set(value.map(video => video.key)).size === value.length;
}

export function isMovie(value: unknown): value is Movie {
  if (!object(value)) return false;
  const { id: movieId, title, externalIds, genres, tmdbId, poster, backdrop, synopsis, durationMinutes,
    classification, originalTitle, releaseDate, releaseYear, score, trailerUrl } = value;
  return id(movieId) && text(title) && object(externalIds)
    && Object.entries(externalIds).every(([key, entry]) => source(key) && text(entry))
    && Array.isArray(genres) && genres.every(text)
    && optional(tmdbId, positiveInteger) && optional(poster, media) && optional(backdrop, media)
    && optional(synopsis, text) && optional(originalTitle, text) && optional(durationMinutes, positiveInteger)
    && optional(classification, (entry) => RATINGS.some(rating => rating === entry))
    && optional(releaseDate, date) && optional(releaseYear, positiveInteger)
    && optional(score, (entry) => finite(entry) && entry >= 0 && entry <= 10)
    && optional(value['imdbId'], entry => typeof entry === 'string' && /^tt\d{7,}$/.test(entry))
    && optional(value['aliasIds'], entry => Array.isArray(entry) && entry.every(id))
    && optional(value['tmdbOriginalTitle'], text) && optional(value['originalReleaseYear'], positiveInteger)
    && ['tmdbOriginalReleaseDate', 'tmdbInternationalReleaseDate', 'tmdbBrazilianReleaseDate'].every(key => optional(value[key], date))
    && optional(value['specialScreening'], entry => entry === 'compilation')
    && optional(value['identityCredits'], entry => object(entry) && ['directors', 'cast']
      .every(key => optional(entry[key], names => Array.isArray(names) && names.every(text))))
    && optional(value['voteCount'], nonnegativeInteger)
    && ['tmdbPosterUrl', 'tmdbFallbackPosterUrl', 'providerPosterUrl'].every(key => optional(value[key], media))
    && optional(value['productionCountries'], entry => Array.isArray(entry)
      && entry.every(code => typeof code === 'string' && /^[A-Z]{2}$/.test(code)))
    && ['isNational', 'isRerelease'].every(key => optional(value[key], entry => typeof entry === 'boolean'))
    && optional(trailerUrl, media) && optional(value['tmdbVideos'], movieVideos);
}

function cinema(value: unknown): value is Cinema {
  if (!object(value)) return false;
  const { id: cinemaId, name, shortName, chain, unit, address, neighborhood, category, website: url, source: provider } = value;
  return id(cinemaId) && [name, shortName, chain, unit, address, neighborhood].every(text)
    && (category === 'comercial' || category === 'cultural') && website(url) && source(provider)
    && optional(value['externalId'], text) && optional(value['externalRoomId'], text);
}

function session(value: unknown): value is Session {
  if (!object(value)) return false;
  const { id: sessionId, movieId, cinemaId, auditorium, startsAt, language, format: primaryFormat,
    formats, attributes, price, bookingUrl, status, source: provider } = value;
  return id(sessionId) && id(movieId) && id(cinemaId) && optional(auditorium, text) && instant(startsAt)
    && optional(language, entry => typeof entry === 'string' && Object.hasOwn(LANGUAGES, entry))
    && optional(primaryFormat, format) && optional(formats, entry => Array.isArray(entry) && entry.every(format))
    && optional(attributes, entry => Array.isArray(entry) && entry.every(text))
    && optional(value['programmingDate'], date) && optional(value['preSale'], entry => typeof entry === 'boolean')
    && optional(value['externalId'], text) && optional(value['externalRoomId'], text)
    && optional(price, (entry) => finite(entry) && entry >= 0)
    && optional(bookingUrl, website) && source(provider)
    && optional(status, entry => typeof entry === 'string'
      && ['disponivel', 'indisponivel', 'pre-venda', 'iniciada', 'encerrada'].includes(entry));
}

function collection(value: unknown): boolean {
  if (!object(value) || !instant(value['attemptedAt'])) return false;
  const { requests, scopes, duplicateFilms, duplicateSessions, retainedSessions } = value;
  return object(requests) && object(scopes) && [duplicateFilms, duplicateSessions, retainedSessions].every(nonnegativeInteger)
    && ['ingresso', 'velox'].every(key => {
      const counts = requests[key];
      const rows = scopes[key];
      return object(counts) && nonnegativeInteger(counts['programming']) && optional(counts['policy'], nonnegativeInteger)
        && Array.isArray(rows) && rows.every(row => object(row) && text(row['target']) && optional(row['date'], date)
          && dates(row['dates']) && nonnegativeInteger(row['sessions'])
          && ['ok', 'empty', 'error'].some(status => status === row['status']) && optional(row['error'], text));
    });
}

function update(value: unknown): value is UpdateMetadata {
  if (!object(value)) return false;
  const { updatedAt, coverage, sources, mock } = value;
  return instant(updatedAt) && typeof mock === 'boolean' && object(coverage)
    && date(coverage['start']) && date(coverage['end']) && coverage['start'] <= coverage['end']
    && optional(value['dates'], dates) && optional(value['collection'], collection)
    && object(sources) && ['ingresso', 'velox'].every((key) => {
      const info = sources[key];
      return object(info) && ['ok', 'partial', 'error'].some(status => status === info['status'])
        && optional(info['updatedAt'], instant);
    });
}

function readCollection<T extends { id: string }>(
  value: unknown, guard: (row: unknown) => row is T, filename: string,
): T[] {
  if (!Array.isArray(value)) throw new Error(filename + ' deve conter uma lista.');
  const ids = new Set<string>();
  return value.map((row: unknown, index) => {
    if (!guard(row) || ids.has(row.id)) throw new Error(filename + ' contém um registro inválido no índice ' + index + '.');
    ids.add(row.id);
    return row;
  });
}

export function validateSchedule(files: { movies: unknown; cinemas: unknown; sessions: unknown; update: unknown }): Schedule {
  const movies = readCollection(files.movies, isMovie, 'filmes.json');
  const cinemas = readCollection(files.cinemas, cinema, 'cinemas.json');
  const sessions = readCollection(files.sessions, session, 'sessoes.json');
  if (!update(files.update)) throw new Error('atualizacao.json contém metadados inválidos.');
  const { coverage, dates: listedDates } = files.update;
  if (listedDates?.some(day => day < coverage.start || day > coverage.end)) {
    throw new Error('atualizacao.json contém datas fora do período de cobertura.');
  }
  const listed = listedDates && new Set(listedDates);
  const movieIds = new Set(movies.map(item => item.id));
  const aliases = new Set<string>();
  for (const movie of movies) {
    for (const alias of movie.aliasIds ?? []) {
      if (movieIds.has(alias) || aliases.has(alias)) throw new Error('Identificador alternativo de filme repetido: ' + alias);
      aliases.add(alias);
    }
  }
  const cinemaSources = new Map(cinemas.map(item => [item.id, item.source]));
  for (const row of sessions) {
    const day = recifeDate(row.startsAt);
    if (!movieIds.has(row.movieId) || cinemaSources.get(row.cinemaId) !== row.source
      || day < coverage.start || day > coverage.end || (listed && !listed.has(day))) {
      throw new Error('Sessão fora do período ou com referências inválidas. ID ' + row.id);
    }
  }
  return { movies, cinemas, sessions, update: files.update };
}
