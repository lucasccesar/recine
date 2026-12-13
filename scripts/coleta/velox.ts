import { defaultTreeAdapter, parse, type DefaultTreeAdapterTypes } from 'parse5';
import ts from 'typescript';
import { z } from 'zod';
import { addDays } from '../../src/app/core/utils/dates.ts';
import { eventReason, isRerelease, providerCountries, providerNames, providerNational } from './catalog.ts';
import { cinemas, veloxOrigin, type VeloxTarget } from './config.ts';
import { dateKey, datePart, duration, externalId, localInstant, normalizeText, optionalText, presentation, rating, secureUrl, stableId, string, type Extracted, type Showing } from './common.ts';

const declarations = ['placeDetailData', 'eventDatesData', 'placeEventsDetailData'] as const;
const statusText = (value: string | undefined) => normalizeText(value ?? '');
const preSaleText = /\bpre venda\b/;
const schedule = z.object({
  id: z.union([z.string(), z.number().int().nonnegative()]).nullish().transform(value => String(value ?? '').trim() || undefined),
  startTime: string, url: optionalText, status: optionalText,
  disable: z.boolean().nullish(), isSoldOut: z.boolean().nullish(), isSessionInitiated: z.boolean().nullish(),
  inPreSale: z.boolean().nullish(), preSale: z.boolean().nullish(),
});
const venueSchema = z.object({ placeCod: z.enum(['FJN', 'RSV']) });
const datesSchema = z.array(z.object({
  date: dateKey, url: optionalText, disabled: z.boolean().nullish(), highlight: z.boolean().nullish(),
}));
const eventsSchema = z.array(z.object({
  event: z.object({
    eventID: externalId, eventTitle: string, originalTitle: optionalText, posterImageURL: optionalText,
    duration: z.union([z.number(), z.string()]).nullish(), genre: optionalText, typeRating: optionalText,
    releaseDate: optionalText, trailerURL: optionalText, salePeriodAlert: optionalText,
    inPreSale: z.boolean().nullish(), preSale: z.boolean().nullish(),
    category: optionalText, eventType: optionalText, countryOrigin: z.unknown().optional(), productionCountries: z.unknown().optional(),
    isReexhibition: z.boolean().nullish(), isRerelease: z.boolean().nullish(),
    additionalInfos: z.array(z.unknown()).nullish(), tags: z.array(z.unknown()).nullish(),
    director: z.unknown().optional(), cast: z.unknown().optional(),
  }),
  rooms: z.array(z.object({
    roomCod: optionalText, roomName: optionalText,
    filters: z.array(z.object({ fCod: optionalText, fCapt: optionalText })).nullish(),
    schedules: z.array(schedule),
  })),
}));

function* descendants(root: DefaultTreeAdapterTypes.ParentNode) {
  const pending = [...root.childNodes].reverse();
  while (pending.length) {
    const node = pending.pop()!;
    yield node;
    if (defaultTreeAdapter.isElementNode(node)) {
      for (let i = node.childNodes.length - 1; i >= 0; i--) pending.push(node.childNodes[i]);
    }
  }
}

function textContent(node: DefaultTreeAdapterTypes.Element): string {
  return Array.from(descendants(node)).filter(defaultTreeAdapter.isTextNode).map(child => child.value).join('');
}

// The supplied fixtures were saved from Firefox's view-source page. Decode that wrapper
// only for local files. HTTP responses are parsed as the original HTML.
export function unwrapVeloxFixture(html: string): string {
  const elements = Array.from(descendants(parse(html))).filter(defaultTreeAdapter.isElementNode);
  const fromViewSource = elements.some(element => element.tagName === 'link'
    && element.attrs.some(attr => attr.name === 'href' && attr.value === 'resource://content-accessible/viewsource.css'));
  const body = elements.find(element => element.tagName === 'body');
  const sourceLines = body && Array.from(descendants(body)).some(node => defaultTreeAdapter.isElementNode(node)
    && node.tagName === 'span' && node.attrs.some(attr => attr.name === 'id' && attr.value.startsWith('line')));
  return fromViewSource && body && sourceLines ? textContent(body) : html;
}

function embeddedData(html: string): Map<string, unknown> {
  const result = new Map<string, unknown>();
  for (const node of descendants(parse(html))) {
    if (!defaultTreeAdapter.isElementNode(node) || node.tagName !== 'script' || node.attrs.some(attr => attr.name === 'src')) continue;
    const script = textContent(node);
    if (!declarations.some(name => script.includes(name))) continue;
    const ast = ts.createSourceFile('embedded.js', script, ts.ScriptTarget.ESNext, false, ts.ScriptKind.JS);
    for (const statement of ast.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (!ts.isIdentifier(declaration.name)) continue;
        const name = declaration.name.text;
        if (!declarations.some(key => key === name)) continue;
        if (!declaration.initializer || result.has(name)) throw new Error('Declaração Velox inválida ou repetida: ' + name);
        result.set(name, JSON.parse(declaration.initializer.getText(ast)));
      }
    }
  }
  return result;
}

function auditoriumCinema(target: VeloxTarget, roomCode?: string, roomName?: string): string {
  const venues = cinemas.filter(cinema => cinema.source === 'velox' && cinema.externalId === target);
  if (target === 'RSV') return 'moviemax-rosa-e-silva';
  const fromCode = venues.find(venue => 'externalRoomId' in venue && venue.externalRoomId === roomCode);
  const byName = venues.find(venue => normalizeText(roomName ?? '').split(' ').includes(normalizeText(venue.unit)));
  if (fromCode && byName && fromCode !== byName) throw new Error('Código e nome da sala divergem na Fundação');
  const cinema = fromCode ?? byName;
  if (!cinema) throw new Error('Unidade da Fundação desconhecida: ' + (roomCode ?? roomName ?? '(sem identificação)'));
  return cinema.id;
}

function discoveredDates(value: unknown, target: VeloxTarget, requestedDay: string): string[] {
  const list = datesSchema.parse(value);
  const selected = list.filter(date => date.highlight).map(date => date.date);
  if (selected.some(day => day !== requestedDay)) throw new Error('Velox retornou outra data no seletor: ' + selected.join(', '));
  const dates = new Set<string>();
  for (const day of list) {
    if (day.disabled) continue;
    if (day.url) {
      const url = new URL(day.url, veloxOrigin);
      const segments = url.pathname.replace(/\/$/, '').split('/');
      if (url.origin !== veloxOrigin || segments.at(-2)?.toUpperCase() !== target || segments.at(-1) !== day.date) {
        throw new Error('Data do seletor Velox aponta para outro cinema ou dia: ' + day.date);
      }
    }
    dates.add(day.date);
  }
  return [...dates].sort();
}

function sessionInstant(programmingDate: string, startTime: string): string {
  // After-midnight sessions can carry a day and month in the displayed time.
  const dated = /^(\d{1,2})\/(\d{1,2})\s+(\S+)$/.exec(startTime);
  if (!dated) return new Date(localInstant(programmingDate, startTime)).toISOString();

  const [, day, month, clock] = dated;
  const suffix = '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
  const civilDate = [programmingDate, addDays(programmingDate, 1)].find(date => date.endsWith(suffix));
  if (!civilDate) throw new Error('Data da sessão Velox incompatível com a programação: ' + startTime);
  return new Date(localInstant(civilDate, clock)).toISOString();
}

export function extractVelox(html: string, target: VeloxTarget, day: string): Extracted {
  const data = embeddedData(html);
  const venue = venueSchema.parse(data.get('placeDetailData'));
  if (venue.placeCod !== target) throw new Error('A página Velox retornou outro complexo: ' + venue.placeCod);
  const dates = discoveredDates(data.get('eventDatesData'), target, day);
  const movies = eventsSchema.parse(data.get('placeEventsDetailData'));
  if (movies.some(movie => movie.rooms.some(room => room.schedules.length)) && !dates.includes(day)) {
    throw new Error('A data com sessões está ausente do seletor Velox: ' + day);
  }

  const rows: Showing[] = [];
  for (const { event, rooms } of movies) {
    const genres = event.genre?.split(/\s*[,;|/]\s*/).filter(Boolean) ?? [];
    const tags = [...event.additionalInfos ?? [], ...event.tags ?? []].flatMap(value =>
      typeof value === 'string' ? [value] : []);
    const countries = providerCountries([event.countryOrigin, event.productionCountries]);
    const directors = providerNames(event.director);
    const cast = providerNames(event.cast);
    const film = {
      externalId: event.eventID, title: event.eventTitle, originalTitle: event.originalTitle,
      poster: secureUrl(event.posterImageURL, veloxOrigin), trailerUrl: secureUrl(event.trailerURL, veloxOrigin),
      durationMinutes: duration(event.duration), classification: rating(event.typeRating),
      genres, productionCountries: countries, isNational: providerNational(countries, [...genres, ...tags]),
      isRerelease: event.isReexhibition || event.isRerelease || isRerelease(event.eventTitle, tags) || undefined,
      identityCredits: directors || cast ? { directors, cast } : undefined,
      exclusionReason: eventReason(genres, event.category ?? event.eventType, tags, event.eventTitle, { velox: event.eventID }),
      releaseDate: datePart(event.releaseDate),
    };
    const moviePresale = event.inPreSale ?? event.preSale
      ?? (preSaleText.test(statusText(event.salePeriodAlert)) ? true : undefined);
    for (const room of rooms) {
      if (!room.schedules.length) continue;
      const cinemaId = auditoriumCinema(target, room.roomCod, room.roomName);
      if (!room.roomCod && !room.roomName) throw new Error('Sala sem identificação na Velox');
      const tags = room.filters?.flatMap(filter => [filter.fCapt, filter.fCod].filter(tag => tag !== undefined)) ?? [];
      const projection = presentation(tags);
      for (const show of room.schedules) {
        const startsAt = sessionInstant(day, show.startTime);
        const label = statusText(show.status);
        const preSale = show.inPreSale ?? show.preSale ?? (preSaleText.test(label) ? true : moviePresale);
        const status = label === 'ja exibido' || label === 'encerrada' ? 'encerrada'
          : show.isSessionInitiated ? 'iniciada' : show.disable || show.isSoldOut ? 'indisponivel'
          : preSale ? 'pre-venda' : show.disable === false ? 'disponivel' : undefined;
        rows.push({
          film,
          session: {
            id: stableId('velox', cinemaId, film.externalId, room.roomCod ?? room.roomName ?? '', startsAt,
              projection.language ?? '', projection.format ?? ''),
            externalId: show.id, externalRoomId: room.roomCod, programmingDate: day,
            cinemaId, source: 'velox', auditorium: room.roomName ?? room.roomCod, startsAt,
            ...projection, status, preSale, bookingUrl: secureUrl(show.url, veloxOrigin),
          },
        });
      }
    }
  }

  // Velox can erase externally assigned IDs once sales close. The slot identity survives
  // that change. Source IDs distinguish the rare case of distinct sessions in the same slot.
  for (const group of Map.groupBy(rows, row => row.session.id).values()) {
    const ids = new Set(group.map(row => row.session.externalId).filter(id => id !== undefined));
    if (ids.size > 1) {
      for (const { session } of group) {
        if (!session.externalId) throw new Error('Sessões Velox ambíguas na mesma sala e horário');
        session.id = stableId('velox', session.id, session.externalId);
      }
    }
  }
  return { dates, rows };
}
