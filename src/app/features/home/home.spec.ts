import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { onTestFinished } from 'vitest';
import { Cinema, Movie, Schedule, Session } from '../../core/models/schedule';
import { ProgrammingStore } from '../../core/services/programming-store';
import { recifeDate } from '../../core/utils/dates';
import { groupBy, timeOrder } from '../../core/utils/programming';
import { routes } from '../../routes';
import { MoviePage } from '../movies/movie';
import { Home } from './home';

const now = Date.parse('2026-12-12T15:00:00Z');
const cinema: Cinema = {
  id: 'cinema', name: 'Cinema Recife', shortName: 'Cinema', chain: 'Rede', unit: 'Recife',
  address: 'Av. Recife', neighborhood: 'Centro', category: 'comercial', website: 'https://example.com', source: 'ingresso',
};
const national: Movie = {
  id: 'filme-nacional', aliasIds: ['filme-alias'], title: 'Águas do Recife', genres: ['Drama'],
  externalIds: { ingresso: '1' }, productionCountries: ['FR', 'BR'],
  releaseDate: '2026-11-12',
  imdbId: 'tt1234567', tmdbId: 10, isRerelease: true,
  tmdbPosterUrl: 'https://image.tmdb.org/t/p/w500/br.jpg', tmdbFallbackPosterUrl: 'https://image.tmdb.org/t/p/w500/en.jpg',
  providerPosterUrl: 'https://example.com/poster.webp',
};
const foreign: Movie = { id: 'estrangeiro', title: 'Outro Filme', genres: ['Drama'], externalIds: {},
  productionCountries: ['US'], tmdbBrazilianReleaseDate: '2026-10-12' };
const announced: Movie = { id: 'anunciado', title: 'Apenas Anunciado', genres: ['Drama'], externalIds: {} };
const archived: Movie = { id: 'arquivado', title: 'Filme fora de cartaz', genres: ['Fantasia'], externalIds: {} };
const base: Session = {
  id: 'sessao-1', movieId: national.id, cinemaId: cinema.id, startsAt: '2027-05-10T22:00:00Z',
  source: 'ingresso', status: 'indisponivel', language: 'legendado',
};
const sessions: Session[] = [base, { ...base, id: 'sessao-2', startsAt: '2027-05-11T23:00:00Z' },
  { ...base, id: 'sessao-3', movieId: foreign.id, status: 'pre-venda', language: 'nacional' },
  { ...base, id: 'sessao-4', movieId: announced.id, status: undefined },
  { ...base, id: 'sessao-5', movieId: foreign.id, startsAt: '2027-05-12T22:00:00Z' }];
const schedule: Schedule = {
  movies: [national, foreign, announced], cinemas: [cinema], sessions,
  update: { updatedAt: '2026-12-12T12:00:00Z', coverage: { start: '2026-12-12', end: '2027-05-12' },
    sources: { ingresso: { status: 'ok' }, velox: { status: 'ok' } }, mock: false,
    dates: ['2027-05-10', '2027-05-11', '2027-05-12'] },
};

describe('navegação do catálogo de filmes', () => {
  const currentSchedule = signal<Schedule | null>(schedule);
  const clock = signal(now);

  beforeEach(() => {
    localStorage.removeItem('recine.watchlist');
    currentSchedule.set(schedule);
    clock.set(now);
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    const testRoutes = routes.filter(route => ['', 'em-cartaz', 'filmes', 'filmes/:id', 'quero-assistir'].includes(route.path ?? '*'))
      .map(({ loadComponent, ...route }) => route.redirectTo ? route : { ...route, component: route.path === 'filmes/:id' ? MoviePage : Home });
    TestBed.configureTestingModule({ providers: [provideRouter(testRoutes), {
      provide: ProgrammingStore,
      useValue: {
        schedule: currentSchedule.asReadonly(), error: () => false, now: clock.asReadonly(), today: () => recifeDate(clock()),
        movieById: () => new Map([[national.id, national], ['filme-alias', national], [foreign.id, foreign], [announced.id, announced]]),
        cinemaById: () => new Map([[cinema.id, cinema]]), genres: () => ['Drama'],
        sessionsByDate: () => groupBy(timeOrder(currentSchedule()?.sessions ?? []), session => recifeDate(session.startsAt)),
      },
    }] });
  });
  afterEach(() => {
    localStorage.removeItem('recine.watchlist');
    vi.unstubAllGlobals();
  });

  it('salva pelo card, mostra o filme na lista e permite removê-lo pelos detalhes', async () => {
    const harness = await RouterTestingHarness.create('/');
    const selector = 'button[aria-label="Quero assistir: Águas do Recife"]';
    const button = harness.routeNativeElement!.querySelector<HTMLButtonElement>(selector)!;
    button.click();
    harness.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(JSON.parse(localStorage.getItem('recine.watchlist') ?? '[]').map((movie: Movie) => movie.id)).toEqual([national.id]);

    await harness.navigateByUrl('/quero-assistir?data=2027-05-12');
    await harness.fixture.whenStable();
    harness.detectChanges();
    const page = harness.routeNativeElement!;
    expect(page.querySelector('h1')?.textContent).toBe('Quero assistir');
    expect(page.querySelectorAll('cine-movie-card')).toHaveLength(1);
    expect([...page.querySelectorAll('[data-day]')].map(button => button.getAttribute('data-day'))).toEqual([
      '2027-05-10', '2027-05-11',
    ]);
    expect(page.querySelector('[data-day][aria-pressed="true"]')?.getAttribute('data-day')).toBe('2027-05-10');
    expect(page.querySelector('.movie-next-session')).toBeNull();
    expect(page.querySelector('button.movie-action')).not.toBeNull();

    await harness.navigateByUrl('/filmes/filme-alias?data=2027-05-10');
    const detailButton = harness.routeNativeElement!.querySelector<HTMLButtonElement>(selector)!;
    expect(detailButton.getAttribute('aria-pressed')).toBe('true');
    detailButton.click();
    await harness.navigateByUrl('/quero-assistir');
    expect(harness.routeNativeElement?.textContent).toContain('Sua lista está vazia');
    expect(JSON.parse(localStorage.getItem('recine.watchlist') ?? 'null')).toEqual([]);
  });

  it('mostra os filmes salvos do dia escolhido e ajusta a data quando o último filme do dia é removido', async () => {
    localStorage.setItem('recine.watchlist', JSON.stringify([national, foreign]));
    const harness = await RouterTestingHarness.create('/quero-assistir');
    await harness.fixture.whenStable();
    const page = harness.routeNativeElement!;
    const titles = () => [...page.querySelectorAll('cine-movie-card h3')].map(title => title.textContent);
    expect(titles()).toEqual([national.title, foreign.title]);

    page.querySelector<HTMLButtonElement>('[data-day="2027-05-11"]')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(titles()).toEqual([national.title]);
    expect(page.querySelector('.movie-link')?.getAttribute('href')).toContain('data=2027-05-11');

    page.querySelector<HTMLButtonElement>('button[aria-label="Quero assistir: Águas do Recife"]')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(page.querySelector('[data-day="2027-05-11"]')).toBeNull();
    expect(page.querySelector('[data-day][aria-pressed="true"]')?.getAttribute('data-day')).toBe('2027-05-10');
    expect(titles()).toEqual([foreign.title]);
  });

  it('remove filmes sem sessões futuras do armazenamento e preserva filmes com sessão e ID antigo', async () => {
    const savedWithAlias = { ...national, id: 'filme-alias', aliasIds: undefined };
    localStorage.setItem('recine.watchlist', JSON.stringify([archived, announced, savedWithAlias]));
    const harness = await RouterTestingHarness.create('/quero-assistir');
    const page = harness.routeNativeElement!;
    expect([...page.querySelectorAll('cine-movie-card h3')].map(title => title.textContent)).toEqual([national.title]);
    expect(JSON.parse(localStorage.getItem('recine.watchlist') ?? 'null')).toEqual([savedWithAlias]);
    await harness.navigateByUrl('/filmes/anunciado');
    expect(harness.routeNativeElement?.querySelector('cine-watchlist-button button')).toBeNull();
  });

  it('aguarda uma programação completa e atualizada antes de remover filmes salvos', async () => {
    const stored = JSON.stringify([archived]);
    localStorage.setItem('recine.watchlist', stored);
    currentSchedule.set(null);
    const harness = await RouterTestingHarness.create('/quero-assistir');
    expect(localStorage.getItem('recine.watchlist')).toBe(stored);

    currentSchedule.set({ ...schedule, update: { ...schedule.update,
      sources: { ingresso: { status: 'partial' }, velox: { status: 'ok' } },
    } });
    harness.detectChanges();
    expect(localStorage.getItem('recine.watchlist')).toBe(stored);

    currentSchedule.set({ ...schedule, update: { ...schedule.update, updatedAt: '2026-12-11T12:00:00Z' } });
    harness.detectChanges();
    expect(localStorage.getItem('recine.watchlist')).toBe(stored);

    currentSchedule.set(schedule);
    harness.detectChanges();
    expect(JSON.parse(localStorage.getItem('recine.watchlist') ?? 'null')).toEqual([]);
    expect(harness.routeNativeElement?.textContent).toContain('Sua lista está vazia');
  });

  it('remove um filme quando a última sessão começa com a lista aberta', async () => {
    const lastSession = { ...base, startsAt: '2026-12-12T15:01:00Z' };
    currentSchedule.set({ ...schedule, sessions: [lastSession] });
    localStorage.setItem('recine.watchlist', JSON.stringify([national]));
    const harness = await RouterTestingHarness.create('/quero-assistir');
    expect(harness.routeNativeElement?.querySelector('cine-movie-card h3')?.textContent).toBe(national.title);

    clock.set(Date.parse(lastSession.startsAt));
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Sua lista está vazia');
    expect(JSON.parse(localStorage.getItem('recine.watchlist') ?? 'null')).toEqual([]);
  });

  it.each(['/em-cartaz', '/quero-assistir'])('abre e fecha os horários em %s sem trocar de página', async path => {
    const url = path + '?data=2027-05-10';
    if (path === '/quero-assistir') localStorage.setItem('recine.watchlist', JSON.stringify([national]));
    const methods = {
      showModal(this: HTMLDialogElement) { this.open = true; },
      close(this: HTMLDialogElement) {
        this.open = false;
        this.dispatchEvent(new Event('close'));
      },
    };
    for (const [name, method] of Object.entries(methods)) {
      const prototype = HTMLDialogElement.prototype;
      const original = Object.getOwnPropertyDescriptor(prototype, name);
      Object.defineProperty(prototype, name, { configurable: true, value: method });
      onTestFinished(() => {
        if (original) Object.defineProperty(prototype, name, original);
        else Reflect.deleteProperty(prototype, name);
      });
    }

    const harness = await RouterTestingHarness.create(url);
    const page = harness.routeNativeElement!;
    expect(page.querySelector('.movie-next-session')).toBeNull();
    for (const host of ['https://www.imdb.com/title/tt1234567/', 'https://letterboxd.com/tmdb/10/']) {
      expect(page.querySelector('cine-movie-card a[href="' + host + '"]')?.getAttribute('target')).toBe('_blank');
    }
    page.querySelector<HTMLButtonElement>('button[aria-label="Ver horários de Águas do Recife"]')!.click();
    harness.detectChanges();
    const dialog = page.querySelector<HTMLDialogElement>('dialog[open]')!;
    expect(dialog.querySelector('h2')?.textContent).toBe(national.title);
    expect(dialog.querySelectorAll('cine-session-group')).toHaveLength(1);
    expect(dialog.querySelector('.dialog-footer a')?.getAttribute('href')).toMatch(
      /^\/filmes\/filme-nacional\?data=2027-05-10(?:&[^#]*)?#sessoes$/,
    );
    expect(TestBed.inject(Router).url).toBe(url);

    dialog.querySelector<HTMLButtonElement>('button[aria-label="Fechar horários"]')!.click();
    harness.detectChanges();
    expect(page.querySelector('dialog')).toBeNull();
    expect(TestBed.inject(Router).url).toBe(url);
  });

  it('abre a página do filme a partir do card e permite consultar as sessões em outro dia', async () => {
    const harness = await RouterTestingHarness.create('/');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('cine-movie-card .movie-action')).toBeNull();
    const next = page.querySelector('.movie-next-session');
    expect(next?.textContent).toBe('Próxima sessão: 10 de maio de 2027');
    expect(next?.querySelector('time')?.getAttribute('datetime')).toBe('2027-05-10');
    expect(page.querySelector('cine-movie-card a[href="https://www.imdb.com/title/tt1234567/"]')).not.toBeNull();
    expect(page.querySelector('cine-movie-card a[href="https://letterboxd.com/tmdb/10/"]')).not.toBeNull();

    page.querySelector<HTMLAnchorElement>('.movie-link')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    const details = harness.routeNativeElement!;
    expect(details.querySelector('h1')?.textContent).toBe(national.title);
    expect(TestBed.inject(Router).url).toBe('/filmes/filme-nacional?data=2027-05-10');
    expect([...details.querySelectorAll('[data-day]')].map(day => day.getAttribute('data-day'))).toEqual(['2027-05-10', '2027-05-11']);
    expect(details.querySelector('cine-session-group time')?.getAttribute('datetime')).toBe(sessions[0].startsAt);

    details.querySelector<HTMLButtonElement>('button[data-day="2027-05-11"]')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(details.querySelector('cine-session-group time')?.getAttribute('datetime')).toBe(sessions[1].startsAt);

    await harness.navigateByUrl('/filmes/filme-nacional?data=2027-05-12');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/filmes/filme-nacional?data=2027-05-10');
    expect(details.querySelector('cine-session-group time')?.getAttribute('datetime')).toBe(sessions[0].startsAt);
  });

  it('combina filtros, mantém o filme esgotado e fornece link direto à data da primeira sessão distante', async () => {
    const harness = await RouterTestingHarness.create('/');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('cine-date-picker')).toBeNull();
    expect(page.querySelectorAll('cine-movie-card')).toHaveLength(2);
    expect(page.textContent).not.toContain('Apenas Anunciado');
    await harness.navigateByUrl('/filmes?q=aguas&cinema=cinema');
    expect(TestBed.inject(Router).url).toBe('/?q=aguas&cinema=cinema');
    expect(page.querySelectorAll('cine-movie-card')).toHaveLength(1);
    expect(page.querySelector('.movie-link')?.getAttribute('href')).toBe('/filmes/filme-nacional?data=2027-05-10');
    expect(page.textContent).toContain('Relançamento');

    let poster = page.querySelector<HTMLImageElement>('cine-movie-card cine-poster img');
    expect(poster?.getAttribute('src')).toBe(national.tmdbPosterUrl);
    poster?.dispatchEvent(new Event('error'));
    harness.detectChanges();
    poster = page.querySelector('cine-movie-card cine-poster img');
    expect(poster?.getAttribute('src')).toBe(national.tmdbFallbackPosterUrl);
    poster?.dispatchEvent(new Event('error'));
    harness.detectChanges();
    expect(page.querySelector('cine-movie-card cine-poster img')?.getAttribute('src')).toBe(national.providerPosterUrl);
  });

  it('ordena por título ou lançamento', async () => {
    const harness = await RouterTestingHarness.create('/');
    const page = harness.routeNativeElement!;
    const titles = () => [...page.querySelectorAll('.movie-card h3')].map(title => title.textContent);
    expect(page.querySelector('h1')?.textContent).toBe('Filmes');
    expect(titles()).toEqual([national.title, foreign.title]);
    const select = page.querySelector<HTMLSelectElement>('.sort-control select')!;
    expect([...select.options].map(option => option.textContent)).toEqual(['Ordem alfabética', 'Data de lançamento']);
    expect(select.value).toBe('lancamento');
    const direction = page.querySelector<HTMLButtonElement>('.sort-direction')!;
    expect(direction.getAttribute('aria-pressed')).toBe('true');
    direction.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(direction.getAttribute('aria-pressed')).toBe('false');
    expect(titles()).toEqual([foreign.title, national.title]);

    select.value = 'titulo';
    select.dispatchEvent(new Event('change'));
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(titles()).toEqual([national.title, foreign.title]);
  });

  it('ignora os filtros removidos e omite os avisos gerais de atualização', async () => {
    localStorage.setItem('recine.hide-started', '1');
    onTestFinished(() => localStorage.removeItem('recine.hide-started'));
    clock.set(Date.parse('2027-05-10T22:15:00Z'));
    currentSchedule.set({
      ...schedule,
      update: { ...schedule.update, sources: { ingresso: { status: 'partial' }, velox: { status: 'error' } } },
    });
    const harness = await RouterTestingHarness.create('/em-cartaz?data=2027-05-10&nacionais=1&ocultar=1');
    const page = harness.routeNativeElement!;
    expect(page.querySelector('.update-notice')).toBeNull();
    expect(page.querySelector('.update-line')?.textContent).toContain('Atualizado');
    expect(page.textContent).not.toContain('Excluir filmes nacionais');
    expect(page.textContent).not.toContain('Ocultar iniciadas');
    expect([...page.querySelectorAll('cine-movie-card h3')].map(title => title.textContent)).toContain(national.title);

    await harness.navigateByUrl('/filmes/filme-nacional?data=2027-05-10');
    expect(harness.routeNativeElement?.querySelector('cine-session-group time')?.getAttribute('datetime')).toBe(base.startsAt);
  });

  it('resolve o alias antigo, mostra links externos válidos e omite links sem identificador', async () => {
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/filmes/filme-alias?data=2027-05-10');
    const page = harness.routeNativeElement!;
    const imdb = page.querySelector('a[href="https://www.imdb.com/title/tt1234567/"]');
    const letterboxd = page.querySelector('a[href="https://letterboxd.com/tmdb/10/"]');
    expect(imdb?.getAttribute('target')).toBe('_blank');
    expect(letterboxd?.getAttribute('target')).toBe('_blank');
    expect(page.textContent).toContain('Relançamento');
    await harness.navigateByUrl('/filmes/estrangeiro');
    expect(harness.routeNativeElement?.querySelector('a[href*="imdb.com"], a[href*="letterboxd.com"]')).toBeNull();
  });
});
