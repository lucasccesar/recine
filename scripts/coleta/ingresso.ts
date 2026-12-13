import { z } from 'zod';
import type { IngressoCinema } from './config.ts';
import { eventReason, isRerelease, providerCountries, providerNames, providerNational } from './catalog.ts';
import { dateKey, datePart, duration, externalId, localInstant, optionalText, presentation, rating, secureUrl, stableId, string, time, type Extracted, type Film } from './common.ts';

const strings = z.array(string).nullish();
const timestamp = z.object({ localDate: optionalText, hour: optionalText }).nullish();
const sessionSchema = z.object({
  id: externalId, room: optionalText, date: timestamp, realDate: timestamp, time: optionalText,
  price: z.number().nonnegative().nullish(), siteURL: optionalText, enabled: z.boolean().nullish(),
  type: strings, types: z.array(z.object({ name: optionalText, alias: optionalText })).nullish(),
});
const movieSchema = z.object({
  id: externalId, title: string, originalTitle: optionalText, contentRating: optionalText,
  duration: z.union([z.number(), z.string()]).nullish(),
  releaseYear: z.number().int().positive().nullish(),
  inPreSale: z.boolean().nullish(),
  genres: strings,
  type: optionalText, tags: strings, isReexhibition: z.boolean().nullish(),
  completeTags: z.array(z.unknown()).nullish(),
  countryOrigin: z.unknown().optional(), productionCountries: z.unknown().optional(),
  director: z.unknown().optional(), cast: z.unknown().optional(),
  images: z.array(z.object({ type: string, url: optionalText })).nullish(),
  trailers: z.array(z.object({ url: optionalText, embeddedUrl: optionalText })).nullish(),
  rooms: z.array(z.object({ name: optionalText, type: strings, sessions: z.array(sessionSchema) })),
});
const responseSchema = z.array(z.object({ date: dateKey, movies: z.array(movieSchema) }));

function startsAt(session: z.output<typeof sessionSchema>, day: string): string {
  const date = session.realDate?.localDate ?? session.date?.localDate;
  if (date) {
    const clock = date.slice(11, 19);
    const dateKey = datePart(date);
    if (!dateKey || !time.test(clock)) throw new Error('Data da sessão Ingresso.com inválida');
    if (/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(date)) {
      return new Date(date).toISOString();
    }
    if (/^[\d-]{10}T\d\d:\d\d:\d\d(?:\.\d+)?$/.test(date)) return localInstant(dateKey, clock);
    throw new Error('Formato de instante desconhecido na Ingresso.com');
  }
  return localInstant(day, session.realDate?.hour ?? session.date?.hour ?? session.time ?? '');
}

export function extractIngresso(payload: unknown, cinema: IngressoCinema): Extracted {
  const days = responseSchema.parse(payload);
  return {
    dates: [...new Set(days.map(row => row.date))].sort(),
    rows: days.flatMap(day => day.movies.flatMap(movie => {
      const tags = [...movie.tags ?? [], ...(movie.completeTags ?? []).flatMap(tag => {
        if (typeof tag === 'string') return [tag];
        if (tag && typeof tag === 'object' && 'name' in tag && typeof tag.name === 'string') return [tag.name];
        return [];
      })];
      const countries = providerCountries([movie.countryOrigin, movie.productionCountries]);
      const directors = providerNames(movie.director);
      const cast = providerNames(movie.cast);
      const film: Film = {
        externalId: movie.id, title: movie.title, originalTitle: movie.originalTitle,
        durationMinutes: duration(movie.duration), classification: rating(movie.contentRating),
        releaseYear: movie.releaseYear ?? undefined, genres: movie.genres ?? [],
        poster: secureUrl(movie.images?.find(image => image.type === 'PosterPortrait')?.url),
        productionCountries: countries, isNational: providerNational(countries, [...movie.genres ?? [], ...tags]),
        isRerelease: movie.isReexhibition || isRerelease(movie.title, tags) || undefined,
        identityCredits: directors || cast ? { directors, cast } : undefined,
        exclusionReason: eventReason(movie.genres ?? [], movie.type, tags, movie.title, { ingresso: movie.id }),
        backdrop: secureUrl(movie.images?.find(image => image.type === 'PosterHorizontal')?.url),
        trailerUrl: secureUrl(movie.trailers?.[0]?.url),
      };
      return movie.rooms.flatMap(room => room.sessions.map(show => {
        const tags = [...(show.type ?? []), ...(room.type ?? []),
          ...(show.types ?? []).flatMap(type => [type.name, type.alias].filter(tag => tag !== undefined))];
        return {
          film,
          session: {
            id: stableId('ingresso', cinema.id, show.id), externalId: show.id,
            source: 'ingresso' as const, cinemaId: cinema.id, programmingDate: day.date,
            auditorium: show.room ?? room.name, startsAt: startsAt(show, day.date),
            ...presentation(tags), price: show.price ?? undefined,
            bookingUrl: secureUrl(show.siteURL),
            preSale: movie.inPreSale ?? undefined,
            status: show.enabled === false ? 'indisponivel' as const : movie.inPreSale ? 'pre-venda' as const
              : show.enabled ? 'disponivel' as const : undefined,
          },
        };
      }));
    })),
  };
}

export function assertUnpaginated(headers: Headers): void {
  const link = headers.get('link') ?? '';
  if (/<[^>]+>[^,]*\brel\s*=\s*["']?next\b/i.test(link)
    || headers.has('x-next-page') || headers.has('x-pagination')
    || headers.has('x-total-pages') || headers.has('content-range')) {
    throw new Error('Resposta da Ingresso.com contém indicação de paginação');
  }
}
