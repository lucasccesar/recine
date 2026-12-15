import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { github } from './github.ts';
import { RequestFailure, type RequestReport } from './http.ts';
import { checkSlot, decideRecovery, runTitle, type Ledger, type Run } from './monitor.ts';
import { chooseWorkflowMode, programming, readPublished } from './programming.ts';
import { latestSlot, schedules, slotById } from './schedule.ts';
import worker, { Watchdog } from './worker.ts';

const date = (time: string) => Date.parse('2026-12-14T' + time + ':00Z');
const slot = slotById('2026-12-14T13:17:00.000Z');
const tick = date('13:45');
const ledger: Ledger = { slot: slot.id, attempts: [] };
const fresh = { attemptedAt: date('13:20'), ingressoAt: date('13:20'), veloxAt: date('13:20') };
const stale = { attemptedAt: date('12:00'), ingressoAt: date('12:00'), veloxAt: date('12:00') };
const failed: Run = { event: 'schedule', id: 1, status: 'completed', conclusion: 'failure',
  title: 'Coleta', created: date('13:17'), updated: date('13:25') };

test('o GitHub e o monitor usam os mesmos doze horários, com primeira verificação 28 minutos depois', async () => {
  const yaml = await readFile(new URL('../../.github/workflows/pages.yml', import.meta.url), 'utf8');
  assert.deepEqual([...yaml.matchAll(/cron: '([^']+)'/g)].map(match => match[1]), schedules);
  const observed: string[] = [];
  const monday = date('00:00');
  for (let time = monday; time < monday + 7 * 24 * 3_600_000; time += 60_000) {
    if (latestSlot(time).time === time) observed.push(new Date(time).toISOString().slice(5, 16));
  }
  assert.deepEqual(observed, ['12-14T13:17', '12-15T13:17', '12-15T21:17', '12-16T13:17', '12-16T17:17',
    '12-16T21:17', '12-17T11:17', '12-17T15:17', '12-17T21:17', '12-18T13:17', '12-19T13:17', '12-20T13:17']);
  assert.notEqual(checkSlot(date('13:30')).id, slot.id);
  assert.equal(checkSlot(tick).id, slot.id);
  assert.equal(latestSlot(date('13:42'), schedules[0]).id, slot.id);
  assert.throws(() => slotById('2026-12-14T13:18:00.000Z'));
});

test('coleta agendada ou recuperação bem-sucedida exige publicação recente dos dois fornecedores', () => {
  assert.equal(decideRecovery(slot, tick, fresh, [], ledger).action, 'healthy');
  const run = { ...failed, event: 'workflow_dispatch', conclusion: 'success', title: runTitle(slot.id, 1) };
  assert.equal(decideRecovery(slot, tick, fresh, [run], { ...ledger, attempts: [{ time: tick }] }).action, 'healthy');
  assert.equal(decideRecovery(slot, tick, { ...fresh, veloxAt: date('12:00') }, [run], ledger).action, 'wait');
});

test('cron ausente dispara recuperação, mas execução atrasada, enfileirada ou ativa bloqueia duplicata', () => {
  assert.deepEqual(decideRecovery(slot, tick, stale, [], ledger),
    { action: 'dispatch', attempt: 1, reason: 'missing_schedule' });
  for (const status of ['queued', 'in_progress', 'pending', 'waiting', 'requested']) {
    assert.deepEqual(decideRecovery(slot, tick, stale, [{ ...failed, status }], ledger),
      { action: 'wait', reason: 'workflow_in_progress' });
  }
  assert.equal(chooseWorkflowMode(slot, date('13:55'), fresh, fresh), 'skip');
  assert.equal(chooseWorkflowMode(slot, Date.parse('2026-12-15T13:20:00Z'), stale, stale), 'skip');
  assert.deepEqual(decideRecovery(slot, Date.parse('2026-12-15T13:30:00Z'), stale, [], ledger),
    { action: 'wait', reason: 'next_schedule_grace' });
});

test('falha parcial respeita o intervalo e publicação interrompida reaproveita a edição completa', () => {
  const partial = programming({ mock: false, collection: { attemptedAt: '2026-12-14T13:20:00Z' },
    sources: { ingresso: { status: 'ok', updatedAt: '2026-12-14T13:20:00Z' },
      velox: { status: 'partial', updatedAt: '2026-12-14T12:00:00Z' } } });
  assert.equal(chooseWorkflowMode(slot, tick, partial, partial), 'collect');
  assert.equal(decideRecovery(slot, tick, partial, [failed], ledger).action, 'wait');
  assert.deepEqual(decideRecovery(slot, date('14:15'), partial, [failed], ledger),
    { action: 'dispatch', attempt: 1, reason: 'incomplete_collection' });
  assert.equal(chooseWorkflowMode(slot, tick, fresh, stale), 'deploy');
  assert.equal(chooseWorkflowMode(slot, tick, fresh, undefined), 'deploy');
});

test('o limite sobrevive à perda da resposta do dispatch e ao reinício do monitor', () => {
  const attempts = ['13:45', '14:30', '15:15'].map(time => ({ time: date(time) }));
  assert.equal(decideRecovery(slot, date('15:30'), stale, [], { ...ledger, attempts }).action, 'wait');
  assert.equal(decideRecovery(slot, date('16:00'), stale, [], { ...ledger, attempts }).action, 'exhausted');
  const history = { ...failed, event: 'workflow_dispatch', title: runTitle(slot.id, 3), updated: date('15:30') };
  assert.equal(decideRecovery(slot, date('16:15'), stale, [history], ledger).action, 'exhausted');
});

test('o dispatch oficial pede coleta com o horário e o índice da tentativa', async () => {
  const client = github('ficticio', async (input, init) => {
    assert.equal(String(input), 'https://api.github.com/repos/lucasccesar/recine/actions/workflows/pages.yml/dispatches');
    assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer ficticio');
    assert.equal(init?.method, 'POST');
    assert.deepEqual(JSON.parse(init?.body as string), {
      ref: 'main', inputs: { coletar: 'true', horario: slot.id, tentativa: '1' },
    });
    return Response.json({ workflow_run_id: 11 });
  });
  assert.equal(await client.dispatch(slot.id, 1), 11);
});

test('o histórico recupera de um timeout e de uma resposta temporária', async () => {
  let calls = 0;
  const events: RequestReport[] = [];
  const client = github('ficticio', async (_input, init) => {
    assert.equal(init?.method, 'GET');
    calls++;
    if (calls === 1) throw new DOMException('timeout', 'TimeoutError');
    if (calls === 2) return new Response(null, { status: 503 });
    return Response.json({ workflow_runs: [], total_count: 0 });
  }, event => events.push(event));
  assert.deepEqual(await client.history(slot.time), { runs: [], needsActiveCheck: false });
  assert.equal(calls, 3);
  assert.deepEqual(events.map(({ attempt, error, status }) => [attempt, error, status]),
    [[1, 'timeout', undefined], [2, 'unavailable', 503], [3, undefined, 200]]);
});

test('execução antiga na fila é detectada mesmo quando não está no histórico recente', async () => {
  const client = github('ficticio', async input => {
    const status = new URL(String(input)).searchParams.get('status');
    return Response.json({ workflow_runs: status === 'queued' ? [{
      id: 11, event: 'schedule', status, conclusion: null, display_title: 'Coleta',
      created_at: '2026-12-13T13:17:00Z', updated_at: '2026-12-13T13:17:00Z',
    }] : [] });
  });
  assert.deepEqual((await client.history(slot.time)).runs, []);
  assert.equal(await client.hasActiveRun(), true);
});

test('a leitura do Pages refaz o ponteiro se uma publicação trocar a edição', async () => {
  const old = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const current = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  let reads = 0;
  const at = '2026-12-14T13:20:00Z';
  const result = await readPublished(async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://recine.pages.dev');
    assert.equal(init?.cache, 'no-store');
    if (url.pathname.endsWith('/current.json')) return Response.json({ snapshot: ++reads === 1 ? old : current });
    if (url.pathname.includes(old)) return new Response(null, { status: 404 });
    assert.equal(url.pathname, '/data/real/' + current + '/atualizacao.json');
    return Response.json({ mock: false, collection: { attemptedAt: at },
      sources: { ingresso: { status: 'ok', updatedAt: at }, velox: { status: 'ok', updatedAt: at } } });
  });
  assert.deepEqual(result, fresh);
  assert.equal(reads, 2);
});

test('o Worker serializa dois disparos, reserva antes do POST e consulta apenas Pages e GitHub', async t => {
  t.mock.method(Date, 'now', () => tick);
  let saved: Ledger | undefined;
  const state = {
    storage: {
      get: async <T>() => structuredClone(saved) as T | undefined,
      put: async <T>(_key: string, value: T) => { saved = structuredClone(value) as Ledger; },
    },
    blockConcurrencyWhile: () => { throw new Error('As consultas de rede não devem bloquear o Durable Object'); },
  };
  let dispatches = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'recine.pages.dev') return publishedResponse(url);
    assert.equal(url.hostname, 'api.github.com');
    if (init?.method === 'POST') {
      assert.equal(saved?.attempts.length, 1);
      assert.equal(saved?.attempts[0].state, 'uncertain');
      dispatches++;
      return Response.json({ workflow_run_id: 12 });
    }
    return Response.json({ workflow_runs: [] });
  });
  const object = new Watchdog(state, { GITHUB_ACTIONS_TOKEN: 'ficticio', WATCHDOG: {
    idFromName: () => ({}), get: () => ({ fetch: async () => new Response(null, { status: 204 }) }),
  } });
  const request = () => new Request('https://watchdog.internal/?time=' + tick, { method: 'POST' });
  const results = await Promise.all([object.fetch(request()), object.fetch(request())]);
  assert.deepEqual(results.map(response => response.status), [204, 204]);
  assert.equal(worker.fetch().status, 404);
  assert.equal(dispatches, 1);
  assert.deepEqual(saved?.attempts, [{ time: tick, runId: 12, state: 'accepted' }]);
});

function publishedResponse(url: URL) {
  if (url.pathname.endsWith('/current.json')) {
    return Response.json({ snapshot: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' });
  }
  const at = new Date(stale.attemptedAt).toISOString();
  return Response.json({ mock: false, collection: { attemptedAt: at }, sources: {
    ingresso: { status: 'ok', updatedAt: at }, velox: { status: 'ok', updatedAt: at },
  } });
}

test('um POST incerto é consultado no histórico antes de qualquer novo disparo, mesmo após reinício', async t => {
  let now = tick;
  t.mock.method(Date, 'now', () => now);
  let saved: Ledger | undefined;
  const state = { storage: {
    get: async <T>() => structuredClone(saved) as T | undefined,
    put: async <T>(_key: string, value: T) => { saved = structuredClone(value) as Ledger; },
  } };
  let dispatches = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === 'recine.pages.dev') return publishedResponse(url);
    if (init?.method === 'POST') {
      dispatches++;
      throw new DOMException('timeout', 'TimeoutError');
    }
    return Response.json({ workflow_runs: now === tick ? [] : [{
      id: 78, event: 'workflow_dispatch', status: 'in_progress', conclusion: null,
      display_title: runTitle(slot.id, 1), created_at: new Date(tick).toISOString(),
      updated_at: new Date(now).toISOString(),
    }] });
  });
  const env = { GITHUB_ACTIONS_TOKEN: 'ficticio', WATCHDOG: {
    idFromName: () => ({}), get: () => ({ fetch: async () => new Response(null, { status: 204 }) }),
  } };
  const request = () => new Request('https://watchdog.internal/?time=' + now, { method: 'POST' });
  await new Watchdog(state, env).fetch(request());
  assert.deepEqual(saved?.attempts, [{ time: tick, state: 'uncertain' }]);
  now = date('14:45');
  await new Watchdog(state, env).fetch(request());
  assert.equal(dispatches, 1);
  assert.deepEqual(saved?.attempts, [{ time: tick, state: 'accepted', runId: 78 }]);
});

test('o GitHub distingue credencial, permissão, limite e resposta inválida sem registrar o token', async () => {
  for (const [status, headers, body, error] of [
    [401, {}, null, 'authentication'],
    [403, {}, null, 'permission'],
    [403, { 'Retry-After': '120' }, null, 'rate_limit'],
    [200, {}, 'malformado', 'invalid_response'],
  ] as const) {
    const events: RequestReport[] = [];
    const client = github('credencial-ficticia', async () => new Response(body, { status, headers }),
      event => events.push(event));
    await assert.rejects(client.history(slot.time), (failure: unknown) => failure instanceof RequestFailure
      && failure.kind === error && failure.status === status
      && (error !== 'rate_limit' || (failure.retryAt ?? 0) > Date.now() + 100_000));
    assert.equal(events.length, 1);
    assert.equal(events[0].status, status);
    assert.ok(!JSON.stringify(events).includes('credencial-ficticia'));
  }
});

test('as consultas autenticadas não seguem redirecionamentos no runtime dos Workers', async () => {
  const client = github('ficticio', async (_input, init) => {
    assert.equal(init?.redirect, 'manual');
    return new Response(null, { status: 302, headers: { Location: 'https://example.invalid/' } });
  });
  await assert.rejects(client.history(slot.time), (failure: unknown) => failure instanceof RequestFailure
    && failure.kind === 'http' && failure.status === 302);
});

test('Retry-After longo é persistido e impede consultas antes do prazo após reiniciar', async t => {
  let now = tick;
  t.mock.method(Date, 'now', () => now);
  let saved: Ledger | undefined;
  const state = { storage: {
    get: async <T>() => structuredClone(saved) as T | undefined,
    put: async <T>(_key: string, value: T) => { saved = structuredClone(value) as Ledger; },
  } };
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.hostname === 'recine.pages.dev') return publishedResponse(url);
    calls++;
    return new Response(null, { status: 429, headers: { 'Retry-After': '1800' } });
  });
  const env = { GITHUB_ACTIONS_TOKEN: 'ficticio', WATCHDOG: {
    idFromName: () => ({}), get: () => ({ fetch: async () => new Response(null, { status: 204 }) }),
  } };
  const request = () => new Request('https://watchdog.internal/?time=' + now, { method: 'POST' });
  await new Watchdog(state, env).fetch(request());
  assert.equal(saved?.retryAt, date('14:15'));
  now = date('14:00');
  await new Watchdog(state, env).fetch(request());
  assert.equal(calls, 1);
  assert.equal(saved?.attempts.length, 0);
});
