import type { ExcludedEvent, MetadataConflict, Movie, Schedule, Session } from '../../src/app/core/models/schedule.ts';
import { normalizeText } from './common.ts';
import { excludedPerformances, providerLinks, specialScreenings } from './movie-links.ts';

const rereleaseWords = /\b(?:re\s?lancamento|re\s?estreia|reexibicao)\b/;
export function isRerelease(title: string, indicators: readonly string[] = []): boolean {
  return /\(\s*\d+[^)]*aniversário\s*\)$/iu.test(title)
    || [title, ...indicators].some(value => rereleaseWords.test(normalizeText(value)));
}

export function titleForMatching(title: string): string {
  return title.replace(/\s*(?:\((?:re[- ]?lançamento|reestreia|reexibição|\d+[^)]*aniversário)\)|[-:–]\s*(?:relançamento|reestreia|reexibição))\s*$/iu, '').trim();
}

export function providerCountries(values: unknown[]): string[] | undefined {
  const countries = values.flatMap(value => Array.isArray(value) ? value : [value]).flatMap(value => {
    const info = value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
    const raw = info?.['iso_3166_1'] ?? info?.['code'] ?? info?.['name'] ?? value;
    if (typeof raw !== 'string') return [];
    return raw.split(/[,;/|]/).map(part => part.trim()).flatMap(part => {
      if (/^(brasil|brazil)$/i.test(part)) return ['BR'];
      return /^[A-Z]{2}$/.test(part) ? [part] : [];
    });
  });
  return countries.length ? [...new Set(countries)] : undefined;
}

export function providerNational(countries: readonly string[] | undefined, indicators: readonly string[]): boolean | undefined {
  if (countries?.length) return countries.includes('BR');
  return indicators.some(value => /^(?:filme nacional|producao brasileira|cinema brasileiro|coproducao brasileira)$/
    .test(normalizeText(value))) ? true : undefined;
}

export function matchingOverride<T>(rules: Readonly<Record<string, T>>, ids: Movie['externalIds']): T | undefined {
  return Object.entries(ids).map(([source, id]) => rules[source + ':' + id]).find(value => value !== undefined);
}

export function providerNames(value: unknown): string[] | undefined {
  const names = (Array.isArray(value) ? value : [value]).flatMap(item => {
    if (item && typeof item === 'object' && 'name' in item) item = item.name;
    return typeof item === 'string' ? item.split(/[,;|]/).map(name => name.trim()).filter(Boolean) : [];
  });
  return names.length ? [...new Set(names)] : undefined;
}

const eventLabels = /^(?:show(?: musical| ao vivo)?|concerto ao vivo|evento nao cinematografico|transmissao esportiva|evento esportivo|teatro ao vivo|stand up|espetaculo ao vivo)$/;
const cinemaLabels = /\b(?:filme concerto|documentari[oa]|concert film|docudrama)\b/;
const liveTransmission = /\b(?:live viewing|live broadcast|transmissao ao vivo|transmissao de show)\b/;
export function eventReason(genres: readonly string[], category?: string, tags: readonly string[] = [], title = '',
  ids: Movie['externalIds'] = {}): string | undefined {
  const confirmed = matchingOverride(excludedPerformances, ids);
  if (confirmed) return confirmed;
  const type = normalizeText(category ?? '');
  const labels = [...genres, ...tags].map(normalizeText);
  if ([type, ...labels].some(value => cinemaLabels.test(value))) return undefined;
  if (eventLabels.test(type)) return 'Categoria de evento do fornecedor: ' + category;
  const event = [...genres, ...tags].find(value => eventLabels.test(normalizeText(value)));
  if (event && [title, ...tags].some(value => liveTransmission.test(normalizeText(value)))) {
    return 'Transmissão identificada pelo título e pela classificação do fornecedor: ' + event;
  }
  return undefined;
}

const titleKey = (value: string | undefined) => normalizeText(titleForMatching(value ?? ''));
const originalYear = (movie: Movie) => movie.originalReleaseYear ?? movie.releaseYear
  ?? (!movie.isRerelease && movie.releaseDate ? Number(movie.releaseDate.slice(0, 4)) : undefined);

function canMatch(a: Movie, b: Movie): boolean {
  if (a.specialScreening || b.specialScreening
    || matchingOverride(specialScreenings, a.externalIds) || matchingOverride(specialScreenings, b.externalIds)) return false;
  const edition = (title: string) => ({
    extended: /\b(?:versao estendida|corte estendido|extended cut|extended version|versao do diretor|director s cut)\b/.test(normalizeText(title)),
    restored: /\b(?:restaurad[oa]|restauracao|remasterizad[oa]|remasterizacao|restored|restoration)\b/.test(normalizeText(title)),
    monochrome: /\b(?:preto e branco|black (?:and )?white|minus colou?r)\b/.test(normalizeText(title))
      || /\/\s*c\s*$/i.test(title),
  });
  const leftEdition = edition(a.title);
  const rightEdition = edition(b.title);
  if (leftEdition.extended !== rightEdition.extended || leftEdition.restored !== rightEdition.restored
    || leftEdition.monochrome !== rightEdition.monochrome) return false;
  if (a.tmdbId && b.tmdbId) return a.tmdbId === b.tmdbId;
  const local = titleKey(a.title) === titleKey(b.title);
  const origA = titleKey(a.originalTitle);
  const origB = titleKey(b.originalTitle);
  const original = Boolean(origA && origA === origB);
  const independent = original && origA !== titleKey(a.title) && origB !== titleKey(b.title);
  const alternate = origA === titleKey(b.title) || origB === titleKey(a.title);
  if (!local && !original && !alternate) return false;
  if (origA && origB && !original && origA !== titleKey(a.title) && origB !== titleKey(b.title)) return false;
  const yearA = originalYear(a);
  const yearB = originalYear(b);
  const gap = yearA && yearB ? Math.abs(yearA - yearB) : 0;
  const runtime = a.durationMinutes && b.durationMinutes ? Math.abs(a.durationMinutes - b.durationMinutes) : 0;
  if (gap > 2) return false;
  if (gap || runtime > 5) return local && independent && (gap <= 1 && runtime <= 5 || gap === 0);
  return true;
}

export function movieConflicts(movieId: string, a: Movie, b: Movie): MetadataConflict[] {
  const items: [string, string | number | undefined, string | number | undefined][] = [
    ['title', a.title, b.title], ['originalTitle', a.originalTitle, b.originalTitle],
    ['durationMinutes', a.durationMinutes, b.durationMinutes], ['classification', a.classification, b.classification],
    ['releaseDate', a.releaseDate, b.releaseDate],
    ['releaseYear', a.releaseYear, b.releaseYear ?? (b.releaseDate ? Number(b.releaseDate.slice(0, 4)) : undefined)],
    ['tmdbId', a.tmdbId, b.tmdbId],
  ];
  return items.flatMap(([field, ingresso, velox]) =>
    ingresso === undefined || velox === undefined
      || (typeof ingresso === 'string' && typeof velox === 'string' ? normalizeText(ingresso) === normalizeText(velox) : ingresso === velox)
      ? [] : [{ movieId, title: a.title, field, ingresso, velox }]);
}

export function reconcileMovies(movies: readonly Movie[], sessions: readonly Session[], previousIds = new Set<string>()) {
  const ingresso = movies.filter(movie => movie.externalIds.ingresso && !movie.externalIds.velox);
  const velox = movies.filter(movie => movie.externalIds.velox && !movie.externalIds.ingresso);
  const matched = new Map<Movie, Movie>();
  const usedVelox = new Set<Movie>();
  for (const link of providerLinks) {
    const a = ingresso.find(movie => movie.externalIds.ingresso === link.ingresso);
    const b = velox.find(movie => movie.externalIds.velox === link.velox);
    if (a && b) {
      matched.set(a, b);
      usedVelox.add(b);
    }
  }
  const possible = new Map(ingresso.filter(a => !matched.has(a))
    .map(a => [a, velox.filter(b => !usedVelox.has(b) && canMatch(a, b))]));
  for (const [a, options] of possible) {
    if (options.length !== 1 || [...possible.values()].filter(list => list.includes(options[0])).length !== 1) continue;
    matched.set(a, options[0]);
    usedVelox.add(options[0]);
  }

  const aliases = new Map<string, string>();
  const conflicts: MetadataConflict[] = [];
  const result = movies.filter(movie => !usedVelox.has(movie)).map(a => {
    const b = matched.get(a);
    if (!b) return a;
    const id = previousIds.has(b.id) && !previousIds.has(a.id) ? b.id : a.id;
    const aliasIds = [...new Set([a.id, b.id, ...a.aliasIds ?? [], ...b.aliasIds ?? []])].filter(value => value !== id);
    aliases.set(a.id, id);
    aliases.set(b.id, id);
    conflicts.push(...movieConflicts(id, a, b));
    const data = Object.fromEntries(Object.entries(a).filter(([, value]) => value !== undefined));
    return {
      ...b, ...data, id, aliasIds, externalIds: { ...b.externalIds, ...a.externalIds },
      genres: [...new Map([...a.genres, ...b.genres].map(genre => [normalizeText(genre), genre])).values()],
      isRerelease: a.isRerelease || b.isRerelease || undefined,
      isNational: a.productionCountries?.length ? a.productionCountries.includes('BR')
        : b.productionCountries?.length ? b.productionCountries.includes('BR') : a.isNational ?? b.isNational,
      title: a.title,
    };
  });
  return {
    movies: result,
    sessions: sessions.map(session => {
      const movieId = aliases.get(session.movieId);
      return movieId && movieId !== session.movieId ? { ...session, movieId } : session;
    }),
    conflicts, merged: matched.size,
  };
}

export function catalogFromSnapshot(schedule: Schedule) {
  const eligible: Movie[] = [];
  const excludedEvents: ExcludedEvent[] = [];
  const excluded = new Set<string>();
  for (const movie of schedule.movies) {
    const reason = eventReason(movie.genres, undefined, [], movie.title, movie.externalIds);
    if (reason) {
      excluded.add(movie.id);
      excludedEvents.push({ title: movie.title, externalIds: movie.externalIds, reason,
        sessions: schedule.sessions.filter(row => row.movieId === movie.id).length });
      continue;
    }
    eligible.push({ ...movie, isRerelease: movie.isRerelease || isRerelease(movie.title) || undefined,
      providerPosterUrl: movie.providerPosterUrl ?? movie.poster,
      specialScreening: matchingOverride(specialScreenings, movie.externalIds) ? 'compilation' : movie.specialScreening });
  }
  return { movies: eligible, sessions: schedule.sessions.filter(row => !excluded.has(row.movieId)), excludedEvents };
}

export function mergeConflicts(prior: readonly MetadataConflict[], fresh: readonly MetadataConflict[], movies: readonly Movie[]) {
  const ids = new Map(movies.flatMap(movie => [movie.id, ...movie.aliasIds ?? []].map(id => [id, movie.id] as const)));
  const all = new Map<string, MetadataConflict>();
  for (const row of [...prior, ...fresh]) {
    const movieId = ids.get(row.movieId);
    if (movieId) all.set(movieId + ':' + row.field, { ...row, movieId });
  }
  return [...all.values()];
}
