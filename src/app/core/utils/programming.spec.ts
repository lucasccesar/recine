import { Movie, Session, UpdateMetadata } from '../models/schedule';
import { groupBy, movieResults, sessionState, timeOrder, upcomingSessions, updateState } from './programming';

const now = Date.parse('2026-12-12T17:00:00-03:00');
const movies: Movie[] = [
  { id: 'mare', title: 'Depois da Maré', originalTitle: 'The Tides', genres: ['Drama'], externalIds: {}, releaseYear: 2025 },
  { id: 'orbita', title: 'A Última Órbita', genres: ['Aventura'], externalIds: {}, releaseDate: '2026-11-02' },
  { id: 'sem-sessao', title: 'Nunca Exibido', genres: ['Aventura'], externalIds: {} },
];

const shows: Session[] = [
  { id: 'a', cinemaId: 'fundacao', movieId: 'mare', auditorium: 'Sala 1', startsAt: '2026-12-12T16:00:00-03:00', language: 'nacional', format: '2D', status: 'disponivel', source: 'velox', price: 0 },
  { id: 'b', cinemaId: 'fundacao', movieId: 'mare', auditorium: 'Sala 1', startsAt: '2026-12-12T18:00:00-03:00', language: 'nacional', format: '2D', status: 'disponivel', source: 'velox' },
  { id: 'c', cinemaId: 'cinemark', movieId: 'orbita', auditorium: 'Sala 2', startsAt: '2026-12-12T20:00:00-03:00', language: 'legendado', format: 'XD', status: 'indisponivel', source: 'ingresso' },
  { id: 'd', cinemaId: 'cinemark', movieId: 'orbita', auditorium: 'Sala 2', startsAt: '2026-12-13T20:00:00-03:00', language: 'dublado', format: '2D', status: 'pre-venda', source: 'ingresso' },
];

describe('filtros e agrupamento', () => {
  it('combina busca insensível a maiúsculas e acentos com filtros da sessão', () => {
    const result = movieResults(movies, shows, {
      query: '  DEPOIS DA MARE ', genre: 'Drama', cinemaId: 'fundacao',
      language: 'nacional', format: '2D',
    });
    expect(result.map(item => item.movie.id)).toEqual(['mare']);
    expect(result[0].sessions.map(row => row.id)).toEqual(['a', 'b']);
    expect(result[0].cinemaIds).toEqual(['fundacao']);
    expect(movieResults(movies, shows, { query: 'tides', format: 'XD' })).toEqual([]);
    expect(movieResults(movies, shows, { query: 'TiDES' })[0].movie.id).toBe('mare');
  });

  it('agrupa por cinema na ordem dos horários e ordena o catálogo', () => {
    const ordered = timeOrder([...shows].reverse());
    expect([...groupBy(ordered, row => row.cinemaId)].map(([id, sessions]) =>
      [id, sessions.map(row => row.id)])).toEqual([['fundacao', ['a', 'b']], ['cinemark', ['c', 'd']]]);
    expect(movieResults(movies, ordered, { sort: 'titulo' }).map(row => row.movie.id)).toEqual(['orbita', 'mare']);
    expect(movieResults(movies, ordered, { sort: 'titulo', descending: true }).map(row => row.movie.id)).toEqual(['mare', 'orbita']);
    const titlesWithSessions = [...ordered, { ...ordered[0], movieId: 'sem-sessao' }];
    expect(movieResults(movies, titlesWithSessions, { sort: 'lancamento' }).map(row => row.movie.id)).toEqual(['mare', 'orbita', 'sem-sessao']);
    expect(movieResults(movies, titlesWithSessions, { sort: 'lancamento', descending: true }).map(row => row.movie.id)).toEqual(['orbita', 'mare', 'sem-sessao']);
  });

  it('calcula início e encerramento independentemente da disponibilidade do fornecedor', () => {
    expect(sessionState(shows[0], now)).toBe('started');
    expect(sessionState(shows[0], now, 60)).toBe('ended');
    expect(sessionState(shows[2], now)).toBe('unavailable');
    expect(sessionState(shows[3], now)).toBe('presale');
  });

  it('inclui pré-vendas e todas as sessões futuras divulgadas', () => {
    expect(upcomingSessions(shows, now).map(row => row.id)).toEqual(['b', 'd']);
    const later = { ...shows[1], id: 'later', startsAt: '2026-12-14T17:15:00-03:00' };
    const unavailable: Session = { ...later, id: 'unavailable', status: 'indisponivel' };
    expect(upcomingSessions([...shows, later, unavailable], now).map(row => row.id)).toEqual(['b', 'd', 'later']);
  });

  it('mostra falha parcial e atualização vencida como informações distintas', () => {
    const update: UpdateMetadata = {
      updatedAt: '2026-12-12T14:00:00Z', coverage: { start: '2026-12-12', end: '2026-12-25' },
      sources: { ingresso: { status: 'partial' }, velox: { status: 'ok' } }, mock: true,
    };
    expect(updateState(update, now, '2026-12-12')).toEqual({ stale: false, affectedSources: ['ingresso'] });
    expect(updateState(update, now, '2026-12-26').stale).toBe(true);
    expect(updateState(update, now + 8 * 60 * 60 * 1000, '2026-12-12').stale).toBe(true);
  });
});
