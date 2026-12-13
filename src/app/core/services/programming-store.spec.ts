import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Cinema, Movie, Session, UpdateMetadata } from '../models/schedule';
import { validateSchedule } from '../utils/validate';
import { ProgrammingStore } from './programming-store';

const movie: Movie = { id: 'filme', title: 'Depois da Maré', externalIds: {}, genres: ['Drama'] };
const cinema: Cinema = {
  id: 'fundacao', name: 'Fundação – Porto', shortName: 'Fundação Porto', chain: 'Cinema da Fundação',
  unit: 'Porto', address: 'Av. Alfredo Lisboa', neighborhood: 'Recife Antigo', category: 'cultural',
  website: 'https://www.fundaj.gov.br/', source: 'velox',
};
const session: Session = {
  id: 'sessao', movieId: movie.id, cinemaId: cinema.id, startsAt: '2026-12-13T01:30:00Z',
  auditorium: 'Sala principal', language: 'nacional', format: '2D', price: 0, status: 'disponivel', source: 'velox',
};
const update: UpdateMetadata = {
  updatedAt: '2026-12-12T17:00:00Z', coverage: { start: '2026-12-12', end: '2026-12-25' },
  sources: { ingresso: { status: 'error' }, velox: { status: 'ok' } }, mock: true,
};
const valid = { movies: [movie], cinemas: [cinema], sessions: [session], update };
const filenames = { movies: 'filmes', cinemas: 'cinemas', sessions: 'sessoes', update: 'atualizacao' };

describe('contrato da programação', () => {
  it('preserva campos opcionais ausentes, gratuidade e falhas de uma fonte', () => {
    const schedule = validateSchedule(valid);
    expect(schedule.movies[0].durationMinutes).toBeUndefined();
    expect(schedule.sessions[0].price).toBe(0);
    expect(schedule.update.sources.ingresso.status).toBe('error');
  });

  it('rejeita duplicatas, referências inválidas, datas inválidas e links inseguros', () => {
    expect(() => validateSchedule({ ...valid, movies: [movie, movie] })).toThrow('filmes.json');
    expect(() => validateSchedule({ ...valid, sessions: [{ ...session, cinemaId: 'inexistente' }] })).toThrow('referências');
    expect(() => validateSchedule({ ...valid, sessions: [{ ...session, source: 'ingresso' }] })).toThrow('referências');
    expect(() => validateSchedule({ ...valid, sessions: [{ ...session, startsAt: '2026-12-32T01:30:00Z' }] })).toThrow('sessoes.json');
    expect(() => validateSchedule({ ...valid, sessions: [{ ...session, bookingUrl: 'javascript:alert(1)' }] })).toThrow('sessoes.json');
    expect(() => validateSchedule({ ...valid, update: { ...update, coverage: { ...update.coverage, end: '2026-12-11' } } })).toThrow('atualizacao.json');
  });
});

describe('carregamento compartilhado por HttpClient', () => {
  let store: ProgrammingStore;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    store = TestBed.inject(ProgrammingStore);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  function respond(files = valid, snapshot: string | null = null): void {
    http.expectOne('data/real/current.json').flush({ snapshot });
    const base = snapshot ? 'data/real/' + snapshot + '/' : 'data/';
    for (const key of Object.keys(filenames) as (keyof typeof filenames)[]) {
      http.expectOne(base + filenames[key] + '.json').flush(files[key]);
    }
  }

  it('carrega uma vez, compartilha o resultado e indexa a sessão no dia civil do Recife', () => {
    store.load();
    store.load();
    expect(store.loading()).toBe(true);
    respond();
    expect(store.loading()).toBe(false);
    expect(store.error()).toBe(false);
    expect(store.sessionsByDate().get('2026-12-12')).toEqual([session]);
    expect(store.movieById().get(movie.id)).toEqual(movie);
    store.load();
    http.expectNone(row => row.url.startsWith('data/'));
  });

  it('permite tentar de novo depois de um erro HTTP', () => {
    store.load();
    http.expectOne('data/real/current.json').flush({ snapshot: null });
    const first = http.match(row => row.url.startsWith('data/'));
    expect(first).toHaveLength(4);
    first[0].flush('Falha', { status: 503, statusText: 'Unavailable' });
    expect(store.error()).toBe(true);
    expect(store.loading()).toBe(false);
    expect(store.schedule()).toBeNull();
    store.load();
    respond();
    expect(store.error()).toBe(false);
    expect(store.schedule()).not.toBeNull();
  });

  it('carrega a edição real validada e atribui os quatro arquivos à mesma versão', () => {
    store.load();
    const snapshot = '2ee02ac6-ba51-4960-820f-bb45f4561a8d';
    respond({ ...valid, update: { ...valid.update, mock: false } }, snapshot);
    http.expectNone('data/filmes.json');
    expect(store.schedule()?.update.mock).toBe(false);
    expect(store.sessionsByDate().get('2026-12-12')).toEqual([session]);
  });

  it('relê o ponteiro quando uma publicação substitui a edição durante o carregamento', () => {
    store.load();
    const oldVersion = '2ee02ac6-ba51-4960-820f-bb45f4561a8d';
    const newVersion = '49194524-b878-42d9-a2db-bae8a6178961';
    http.expectOne('data/real/current.json').flush({ snapshot: oldVersion });
    const oldFiles = http.match(row => row.url.startsWith('data/real/' + oldVersion));
    expect(oldFiles).toHaveLength(4);
    oldFiles[0].flush('Edição substituída', { status: 404, statusText: 'Not Found' });
    expect(oldFiles.slice(1).every(file => file.cancelled)).toBe(true);
    expect(store.loading()).toBe(true);
    respond({ ...valid, update: { ...valid.update, mock: false } }, newVersion);
    expect(store.schedule()?.sessions).toEqual([session]);
    expect(store.error()).toBe(false);
  });

  it('publica erro em vez de um catálogo parcialmente inválido', () => {
    store.load();
    respond({ ...valid, sessions: [{ ...session, movieId: 'desconhecido' }] });
    expect(store.error()).toBe(true);
    expect(store.schedule()).toBeNull();
  });
});
