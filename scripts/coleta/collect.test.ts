import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { collect } from './collect.ts';
import { ingressoCinemas, ingressoUrl, veloxUrl, type VeloxTarget } from './config.ts';
import { createHttp, veloxIntervalMs } from './http.ts';
import { assertUnpaginated, extractIngresso } from './ingresso.ts';
import { normalizeCatalog } from './normalize.ts';
import { withSnapshot } from './snapshot.ts';
import { extractVelox, unwrapVeloxFixture } from './velox.ts';

const relevant = new Date('2026-12-13T02:00:00Z');
const today = '2026-12-12';
const later = '2027-06-25';
const further = '2027-08-17';
const fixtures = new URL('../../fixtures/', import.meta.url);
const jsonFixture: unknown = JSON.parse(await readFile(new URL('ingresso/sessoes.json', fixtures), 'utf8'));
const [fjn, rsv] = await Promise.all(['fundacao', 'moviemax'].map(async name =>
  unwrapVeloxFixture(await readFile(new URL('velox/' + name + '.html', fixtures), 'utf8'))));

const text = (body: string, contentType = 'text/html', status = 200) =>
  new Response(body, { status, headers: { 'content-type': contentType } });

function veloxPage(target: VeloxTarget, date: string, available: string[], events: unknown[] = []): string {
  const dates = available.map(day => ({ date: day, url: veloxUrl(target, day), highlight: day === date, disabled: false }));
  return '<script>var placeDetailData = ' + JSON.stringify({ placeCod: target })
    + '; var eventDatesData = ' + JSON.stringify(dates) + '; var placeEventsDetailData = '
    + JSON.stringify(events) + "; throw new Error('Não execute este código');</script>";
}

function transport(overrides: {
  status?: Map<string, number>; failed?: Set<string>; empty?: Set<string>; expanding?: boolean;
} = {}) {
  const urls: string[] = [];
  const timeline: (string | number)[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = String(input);
    urls.push(url);
    if (new URL(url).hostname === 'www.veloxtickets.com') timeline.push(url);
    assert.equal(init?.credentials, 'omit');
    assert.equal(init?.redirect, 'manual');
    assert.ok(init?.signal);
    const status = overrides.status?.get(url) ?? (overrides.failed?.has(url) ? 503 : undefined);
    if (status) return new Response('Indisponível', {
      status, headers: status === 429 ? { 'retry-after': '120' } : {},
    });
    if (ingressoCinemas.some(cinema => ingressoUrl(cinema) === url)) return text(
      JSON.stringify(overrides.empty?.has(url) ? [] : jsonFixture), 'application/json',
    );
    if (url === veloxUrl('FJN', today)) {
      return text(fjn.replace(/var eventDatesData = \[.*\];/, `var eventDatesData = ${JSON.stringify([
        { date: today, highlight: true }, { date: later }, { date: later },
        ...(!overrides.expanding ? [] : [{ date: '2027-06-24', disabled: true }]),
      ])};`));
    }
    if (url === veloxUrl('RSV', today)) return text(rsv);
    if (url === veloxUrl('FJN', later)) {
      const dates = overrides.expanding ? [later, further, further] : [later];
      return text(veloxPage('FJN', later, dates, overrides.empty?.has(url) ? [] : [{
        event: { eventID: '999', eventTitle: 'Outro filme', inPreSale: true },
        rooms: [{ roomCod: 'FJNS01', filters: [], schedules: [{ id: 'show', startTime: '19:15', disable: true }] }],
      }]));
    }
    if (overrides.expanding && url === veloxUrl('FJN', further)) return text(veloxPage('FJN', further, [further, later]));
    const day = url.split('/').at(-1)!;
    if (url === veloxUrl('RSV', day) && extractVelox(rsv, 'RSV', today).dates.includes(day)) {
      return text(veloxPage('RSV', day, [day]));
    }
    assert.fail('Requisição não prevista: ' + url);
  };
  return { http: createHttp(fetch, async wait => { timeline.push(wait); }), urls, timeline };
}

test('Ingresso usa a data civil da madrugada, registra flags e extrai todas as datas sem paginação', () => {
  const { dates, rows } = extractIngresso(jsonFixture, ingressoCinemas[0]);
  assert.deepEqual(dates, [today, '2026-12-14', later]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].session.startsAt, '2026-12-13T03:05:00.000Z');
  assert.equal(rows[0].session.programmingDate, today);
  assert.equal(rows[0].session.price, 0);
  assert.equal(rows[0].session.language, 'legendado');
  assert.deepEqual(rows[0].session.formats, ['2D', 'IMAX']);
  assert.equal(rows[1].session.status, 'indisponivel');
  assert.equal(rows[2].session.status, 'pre-venda');
  assert.deepEqual(rows[2].session.formats, ['3D', 'XPLUS']);
  assert.deepEqual(extractIngresso([], ingressoCinemas[0]), { dates: [], rows: [] });
  assert.throws(() => extractIngresso({ data: [] }, ingressoCinemas[0]));
  assert.throws(() => assertUnpaginated(new Headers({ link: '<https://example.com/page=2>; rel="next"' })), /paginação/);
});

test('fixtures Velox incluem as datas completas do seletor, as três unidades e quatro salas internas', () => {
  const foundation = extractVelox(fjn, 'FJN', today);
  const moviemax = extractVelox(rsv, 'RSV', today);
  assert.deepEqual(foundation.dates, ['12', '13', '14', '15', '16', '17', '18', '19', '20'].map(day => '2026-12-' + day));
  assert.equal(moviemax.dates.length, 12);
  assert.equal(moviemax.dates.at(-1), '2026-12-23');
  assert.equal(foundation.rows.length, 10);
  assert.equal(new Set(foundation.rows.map(row => row.film.externalId)).size, 10);
  assert.deepEqual([...new Set(foundation.rows.map(row => row.session.cinemaId))].sort(),
    ['fundacao-derby', 'fundacao-museu', 'fundacao-porto']);
  assert.equal(moviemax.rows.length, 16);
  assert.equal(new Set(moviemax.rows.map(row => row.film.externalId)).size, 5);
  assert.deepEqual([...new Set(moviemax.rows.map(row => row.session.externalRoomId))].sort(),
    ['RSVS01', 'RSVS02', 'RSVS03', 'RSVS04']);
  assert.ok(moviemax.rows.every(row => row.session.cinemaId === 'moviemax-rosa-e-silva'));
  assert.ok(moviemax.rows.some(row => row.session.status === 'encerrada' && row.session.externalId === undefined));
  assert.ok(moviemax.rows.some(row => row.session.bookingUrl?.startsWith('https://www.veloxtickets.com/Portal/Ingressos/')));
  assert.ok(moviemax.rows.some(row => row.session.language === 'dublado'));
  assert.ok(moviemax.rows.every(row => row.session.format === undefined));
  assert.throws(() => extractVelox(rsv, 'FJN', today), /complexo/);
  assert.throws(() => extractVelox(rsv, 'RSV', later), /outra data/);
});

test('Velox valida JSON puro e diferencia coleção vazia de payload ausente ou inválido', () => {
  const html = veloxPage('FJN', today, [today, later]);
  assert.deepEqual(extractVelox(html, 'FJN', today), { dates: [today, later], rows: [] });
  assert.throws(() => extractVelox('<html>Verificação de acesso</html>', 'FJN', today));
  assert.throws(() => extractVelox(html.replace('placeEventsDetailData = []', 'placeEventsDetailData = JSON.parse("[]")'), 'FJN', today));
});

test('Velox mantém a identidade da sessão quando o ID externo desaparece e separa sessões distintas', () => {
  const event = { eventID: 101, eventTitle: 'Filme' };
  const future = { id: 'ab', startTime: '19:00', disable: false };
  const past = { id: '', startTime: '19:00', disable: true, isSessionInitiated: true, status: 'Já exibido' };
  const extract = (schedules: unknown[]) => extractVelox(veloxPage('FJN', today, [today], [{
    event, rooms: [{ roomName: 'Cinema da Fundação/Museu', schedules }],
  }]), 'FJN', today).rows.map(row => row.session);
  assert.equal(extract([future])[0].id, extract([past])[0].id);
  assert.equal(extract([future])[0].cinemaId, 'fundacao-museu');
  assert.equal(new Set(extract([future, { ...future, id: 'ac' }]).map(row => row.id)).size, 2);
});

test('Velox usa a data civil indicada no horário da madrugada, inclusive na virada do ano', () => {
  const day = '2026-12-31';
  const extract = (startTime: string) => extractVelox(veloxPage('RSV', day, [day], [{
    event: { eventID: 101, eventTitle: 'Filme' },
    rooms: [{ roomCod: 'RSVS02', schedules: [{ startTime, isSpecial: true, disable: false }] }],
  }]), 'RSV', day).rows[0].session;

  assert.equal(extract('01/01 00:01').startsAt, '2027-01-01T03:01:00.000Z');
  assert.equal(extract('01/01 00:01').programmingDate, day);
  assert.equal(extract('31/12 23:59').startsAt, '2027-01-01T02:59:00.000Z');
  assert.throws(() => extract('02/01 00:01'), /incompatível/);
});

test('une filmes por títulos compatíveis e preserva sessões de salas e fornecedores diferentes', () => {
  const { rows } = extractIngresso(jsonFixture, ingressoCinemas[0]);
  const foundation = extractVelox(fjn, 'FJN', today).rows[0];
  const cross = { ...foundation, film: { ...foundation.film, title: 'Depois da Ponte', originalTitle: 'After the Bridge',
    releaseDate: undefined, releaseYear: 2026, durationMinutes: 99 } };
  const catalog = normalizeCatalog([...rows, rows[0], cross]);
  assert.equal(catalog.movies.length, 2);
  assert.equal(catalog.sessions.length, 4);
  assert.equal(catalog.duplicateSessions, 1);
  assert.equal(catalog.duplicateFilms, 1);
  assert.deepEqual(catalog.movies.find(movie => movie.externalIds.velox)?.externalIds, { ingresso: '100', velox: cross.film.externalId });
  const stable = normalizeCatalog([cross], catalog);
  assert.equal(stable.sessions[0].movieId, catalog.sessions.find(show => show.source === 'velox')?.movieId);
  const differentYear = normalizeCatalog([...rows, { ...cross, film: { ...cross.film, releaseYear: 1973 } }]);
  assert.equal(differentYear.duplicateFilms, 0);
});

test('coleta seis complexos e cada data da Velox uma vez, retém falhas por cinema e data e remove resultados vazios', async () => {
  const first = transport();
  const baseline = await collect(relevant, first.http);
  assert.ok(baseline.schedule);
  assert.equal(baseline.complete, true);
  assert.deepEqual(baseline.report.requests, { ingresso: { programming: 6 }, velox: { programming: 14 } });
  assert.equal(new Set(first.urls).size, first.urls.length);
  const veloxUrls = first.urls.filter(url => url.startsWith('https://www.veloxtickets.com/'));
  assert.deepEqual(first.timeline, veloxUrls.flatMap((url, index) => index ? [veloxIntervalMs, url] : [url]));
  assert.ok(baseline.schedule.update.dates?.includes(later));
  const staleCinema = ingressoCinemas[0];
  const emptyCinema = ingressoCinemas[1];
  const next = transport({
    failed: new Set([ingressoUrl(staleCinema), veloxUrl('FJN', later)]),
    empty: new Set([ingressoUrl(emptyCinema)]),
  });
  const partial = await collect(new Date('2026-12-13T02:01:00Z'), next.http, baseline.schedule);
  assert.ok(partial.schedule);
  assert.equal(partial.complete, false);
  assert.equal(partial.report.requests.ingresso.programming, 7);
  assert.equal(partial.report.requests.velox.programming, 15);
  assert.equal(partial.report.retainedSessions, 4);
  assert.equal(partial.schedule.update.sources.ingresso.status, 'partial');
  assert.equal(partial.schedule.update.sources.velox.status, 'partial');
  assert.equal(partial.report.scopes.ingresso.find(row => row.target === emptyCinema.id)?.status, 'empty');
  assert.ok(partial.schedule.sessions.some(row => row.cinemaId === staleCinema.id));
  assert.ok(partial.schedule.sessions.some(row => row.cinemaId === 'fundacao-porto' && row.programmingDate === later
    && row.status === 'indisponivel' && row.preSale));
  assert.ok(!partial.schedule.sessions.some(row => row.cinemaId === emptyCinema.id));
});

test('só consulta datas habilitadas e processa uma única vez uma data descoberta em outra resposta', async () => {
  const { http, urls } = transport({ expanding: true });
  const result = await collect(relevant, http);
  assert.equal(result.complete, true);
  assert.equal(result.report.requests.velox.programming, 15);
  assert.deepEqual(urls.filter(url => url.includes('/FJN/')), [today, later, further].map(day => veloxUrl('FJN', day)));
  assert.ok(result.schedule?.update.dates?.includes(further));
});

test('HTTP 403 não é repetido e preserva o complexo afetado, com coleta normal do outro', async () => {
  const baseline = await collect(relevant, transport().http);
  const blocked = transport({ status: new Map([[veloxUrl('FJN', today), 403]]) });
  const result = await collect(relevant, blocked.http, baseline.schedule);
  assert.equal(result.complete, false);
  assert.deepEqual(result.report.requests.velox, { programming: 13 });
  assert.equal(result.report.retainedSessions, 11);
  assert.deepEqual(blocked.urls.filter(url => url.includes('/FJN/')), [veloxUrl('FJN', today)]);
  assert.equal(result.report.scopes.velox[0].error, 'HTTP 403');
  assert.equal(result.schedule?.update.sources.velox.status, 'partial');
});

test('HTTP 429 suspende a Velox sem nova tentativa e preserva datas e complexos pendentes', async () => {
  const baseline = await collect(relevant, transport().http);
  const limited = transport({ status: new Map([[veloxUrl('FJN', later), 429]]) });
  const next = new Date('2026-12-13T02:01:00Z');
  const result = await collect(next, limited.http, baseline.schedule);
  assert.equal(result.complete, false);
  assert.deepEqual(result.report.requests.velox, { programming: 2 });
  assert.equal(result.report.retainedSessions, 17);
  assert.equal(result.schedule?.update.sources.velox.status, 'partial');
  assert.equal(result.schedule?.update.sources.velox.updatedAt, baseline.schedule?.update.sources.velox.updatedAt);
  assert.equal(result.report.scopes.velox[1].error, 'HTTP 429');
  assert.match(result.report.scopes.velox[2].error ?? '', /adiada após HTTP 429/);
  assert.ok(!limited.urls.some(url => url.includes('/RSV/')));
});

test('falha integral não devolve novo catálogo para publicar', async () => {
  const baseline = await collect(relevant, transport().http);
  const status = new Map(ingressoCinemas.map(cinema => [ingressoUrl(cinema), 403]));
  status.set(veloxUrl('FJN', today), 403);
  status.set(veloxUrl('RSV', today), 403);
  const result = await collect(relevant, transport({ status }).http, baseline.schedule);
  assert.equal(result.complete, false);
  assert.equal(result.schedule, undefined);
  assert.ok(result.report.scopes.ingresso.every(scope => scope.status === 'error'));
  assert.ok(result.report.scopes.velox.every(scope => scope.status === 'error'));
});

test('atualização parcial remove dias passados, mantendo sessões da madrugada no dia civil atual', async () => {
  const baseline = await collect(relevant, transport().http);
  const nextDay = '2026-12-13';
  const status = new Map([[veloxUrl('FJN', nextDay), 403], [veloxUrl('RSV', nextDay), 403]]);
  const result = await collect(new Date('2026-12-13T03:00:00Z'), transport({ status }).http, baseline.schedule);
  assert.ok(result.schedule);
  assert.equal(result.schedule.update.coverage.start, nextDay);
  assert.ok(result.schedule.sessions.some(row => row.programmingDate === today && row.startsAt === '2026-12-13T03:05:00.000Z'));
  assert.ok(result.schedule.sessions.every(row => Date.parse(row.startsAt) >= Date.parse('2026-12-13T03:00:00Z')));
});

test('snapshots permanecem íntegros se houver falha antes da publicação e excluem gravações simultâneas', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'recine-test-'));
  try {
    const snapshot = await withSnapshot(dir, previous => collect(relevant,
      transport({ status: new Map([[veloxUrl('FJN', today), 429]]) }).http, previous));
    assert.ok(snapshot.schedule);
    const currentPath = join(dir, 'current.json');
    const before = await readFile(currentPath, 'utf8');
    const pointer = JSON.parse(before);
    assert.deepEqual((await readdir(join(dir, pointer.snapshot))).sort(),
      ['atualizacao.json', 'cinemas.json', 'filmes.json', 'sessoes.json']);
    await withSnapshot(dir, async previous => {
      assert.ok(previous);
      await assert.rejects(withSnapshot(dir, async () => ({})), /em andamento/);
      return {};
    });
    await assert.rejects(withSnapshot(dir, async () => { throw new Error('falha intermédia'); }), /intermédia/);
    assert.equal(await readFile(currentPath, 'utf8'), before);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
