import type { CollectionReport, CollectionScope, Movie, Schedule, ScheduleSource, Session, UpdateMetadata } from '../../src/app/core/models/schedule.ts';
import { recifeDate } from '../../src/app/core/utils/dates.ts';
import { validateSchedule } from '../../src/app/core/utils/validate.ts';
import { cinemas, ingressoCinemas, ingressoUrl, veloxTargets, veloxUrl, type VeloxTarget } from './config.ts';
import type { Extracted } from './common.ts';
import { mergeConflicts } from './catalog.ts';
import { HttpStatusError, type createHttp } from './http.ts';
import { assertUnpaginated, extractIngresso } from './ingresso.ts';
import { normalizeCatalog } from './normalize.ts';
import { extractVelox } from './velox.ts';

type Scope = { info: CollectionScope; data?: Extracted };
type Http = ReturnType<typeof createHttp>;

function scope(target: string, date: string | undefined, result: Extracted | Error): Scope {
  if (result instanceof Error) return { info: { target, date, dates: [], status: 'error', sessions: 0, error: result.message } };
  return {
    info: { target, date, dates: result.dates, status: result.rows.length ? 'ok' : 'empty', sessions: result.rows.length },
    data: result,
  };
}

const asError = (error: unknown) => error instanceof Error ? error : new Error(String(error));

async function ingresso(http: Http): Promise<Scope[]> {
  return Promise.all(ingressoCinemas.map(async cinema => {
    try {
      const response = await http.programming(ingressoUrl(cinema), 'ingresso');
      assertUnpaginated(response.headers);
      return scope(cinema.id, undefined, extractIngresso(JSON.parse(response.body), cinema));
    } catch (error) {
      return scope(cinema.id, undefined, asError(error));
    }
  }));
}

async function velox(http: Http, today: string): Promise<Scope[]> {
  const targets = Object.keys(veloxTargets) as VeloxTarget[];
  const results: Scope[] = [];
  let rateLimited = false;
  for (const target of targets) {
    let forbidden = false;
    // The set is both the queue and the record of dates already scheduled.
    const announced = new Set([today]);
    for (const date of announced) {
      if (rateLimited || forbidden) {
        const status = rateLimited ? '429' : '403';
        results.push(scope(target, date, new Error('Consulta adiada após HTTP ' + status + ' da Velox')));
        continue;
      }
      try {
        const response = await http.programming(veloxUrl(target, date), 'velox');
        const data = extractVelox(response.body, target, date);
        const discovered = data.dates.filter(day => !announced.has(day));
        for (const day of discovered) announced.add(day);
        results.push(scope(target, date, { ...data, dates: [date, ...discovered] }));
      } catch (error) {
        if (error instanceof HttpStatusError) {
          rateLimited = error.status === 429;
          forbidden = error.status === 403;
        }
        results.push(scope(target, date, asError(error)));
      }
    }
  }
  return results;
}

function lastSessionDay(session: Session): string {
  return session.programmingDate ?? recifeDate(session.startsAt);
}

function retainPrevious(previous: Schedule | undefined, collected: Record<ScheduleSource, Scope[]>) {
  const cinemasById = new Map(cinemas.map(cinema => [String(cinema.id), cinema.externalId]));
  const ingresso = new Set(collected.ingresso.filter(job => !job.data).map(job => job.info.target));
  return previous?.sessions.filter(session => {
    if (session.source === 'ingresso') return ingresso.has(session.cinemaId);
    const jobs = collected.velox.filter(job => job.info.target === cinemasById.get(session.cinemaId));
    return !jobs[0]?.data || jobs.some(job => !job.data && job.info.date === lastSessionDay(session));
  }) ?? [];
}

export interface CollectionResult {
  schedule?: Schedule;
  report: CollectionReport;
  complete: boolean;
}

export async function collect(now: Date, http: Http, previous?: Schedule, history: readonly Movie[] = []): Promise<CollectionResult> {
  const today = recifeDate(now);
  const attemptedAt = now.toISOString();
  const [ingressoScopes, veloxScopes] = await Promise.all([ingresso(http), velox(http, today)]);
  const collected = { ingresso: ingressoScopes, velox: veloxScopes };
  const scopes = { ingresso: ingressoScopes.map(job => job.info), velox: veloxScopes.map(job => job.info) };
  const currentDay = (row: Pick<Session, 'startsAt'>) => recifeDate(row.startsAt) >= today;
  const retained = retainPrevious(previous, collected).filter(currentDay);
  const jobs = [...ingressoScopes, ...veloxScopes];
  const validJobs = jobs.flatMap(job => job.data ? [job.data] : []);
  const catalog = normalizeCatalog(validJobs.flatMap(data => data.rows).filter(row => currentDay(row.session)),
    { movies: [...history, ...previous?.movies ?? []] }, retained);
  const report: CollectionReport = {
    attemptedAt, requests: http.counts, scopes,
    duplicateFilms: catalog.duplicateFilms, duplicateSessions: catalog.duplicateSessions, retainedSessions: retained.length,
  };
  const complete = jobs.every(job => job.data);
  if (!validJobs.length) return { report, complete };

  function sourceMetadata(source: ScheduleSource): UpdateMetadata['sources'][ScheduleSource] {
    const successful = collected[source].filter(job => job.data).length;
    return {
      status: !successful ? 'error' : successful === collected[source].length ? 'ok' : 'partial',
      updatedAt: successful === collected[source].length ? attemptedAt : previous?.update.sources[source].updatedAt,
    };
  }

  const dates = [...new Set([...validJobs.flatMap(data => data.dates), ...catalog.sessions.map(row => recifeDate(row.startsAt))])]
    .filter(date => date >= today).sort();
  const days = [...new Set([today, ...dates])].sort();
  const schedule = validateSchedule({
    movies: catalog.movies, cinemas: [...cinemas], sessions: catalog.sessions,
    update: {
      updatedAt: validJobs.length ? attemptedAt : previous?.update.updatedAt,
      coverage: { start: days[0], end: days.at(-1) },
      sources: { ingresso: sourceMetadata('ingresso'), velox: sourceMetadata('velox') },
      mock: false, dates, collection: report,
      catalog: { conflicts: mergeConflicts(previous?.update.catalog?.conflicts ?? [], catalog.conflicts, catalog.movies),
        excludedEvents: catalog.excludedEvents },
    },
  });
  return { schedule, report, complete };
}
