import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LucideArrowUp, LucideInfo, LucideX } from '@lucide/angular';
import { ProgrammingStore } from '../../core/services/programming-store';
import { ScheduleQuery } from '../../core/services/schedule-query';
import { Watchlist } from '../../core/services/watchlist';
import { longDay, recifeDate } from '../../core/utils/dates';
import { futureFilmSessions, movieResults, type MovieResult } from '../../core/utils/programming';
import { DatePicker } from '../../shared/components/date-picker';
import { FORMAT_OPTIONS, LANGUAGE_OPTIONS, Search, SelectFilter } from '../../shared/components/filters';
import { MovieCard } from '../../shared/components/movie-card';
import { Empty, LoadError, Loading, UpdateIndicator } from '../../shared/components/states';
import { QuickTimes } from './quick-times';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ScheduleQuery],
  imports: [
    DatePicker, Search, SelectFilter, MovieCard, Empty, LoadError, Loading, UpdateIndicator, QuickTimes,
    LucideArrowUp, LucideInfo, LucideX,
  ],
  templateUrl: './home.html',
})
export class Home {
  readonly store = inject(ProgrammingStore);
  readonly query = inject(ScheduleQuery);
  private readonly routeData = inject(ActivatedRoute).snapshot.data;
  private readonly watchlist = inject(Watchlist);
  readonly allMovies = this.routeData['allMovies'] === true;
  readonly watchlistPage = this.routeData['watchlist'] === true;
  readonly heading = this.watchlistPage ? 'Quero assistir' : this.allMovies ? 'Filmes' : 'Filmes em cartaz';
  readonly quickMovie = signal('');
  readonly languages = LANGUAGE_OPTIONS;
  readonly formats = FORMAT_OPTIONS;
  readonly sorts = [
    { value: 'titulo', label: 'Ordem alfabética' },
    { value: 'lancamento', label: 'Data de lançamento' },
  ];
  readonly cinemas = computed(() => this.store.schedule()?.cinemas.map(cinema => ({ value: cinema.id, label: cinema.name })) ?? []);
  readonly savedMovies = computed(() => {
    const catalog = this.store.movieById();
    const movies = this.watchlist.movies().map(saved => catalog.get(saved.id) ?? saved);
    return [...new Map(movies.map(movie => [movie.id, movie])).values()];
  });
  readonly days = computed(() => {
    if (!this.watchlistPage) return this.query.days();
    const today = this.store.today();
    const savedIds = new Set(this.savedMovies().map(movie => movie.id));
    return [...this.store.sessionsByDate()]
      .filter(([day, sessions]) => day >= today && sessions.some(session => savedIds.has(session.movieId)))
      .map(([day]) => day)
      .sort();
  });
  readonly day = computed(() => {
    const requested = this.query.day();
    if (!this.watchlistPage) return requested;
    const days = this.days();
    return days.includes(requested) ? requested : days[0] ?? requested;
  });
  readonly dateLabel = computed(() => longDay(this.day()));
  readonly sessionParams = computed(() => ({ ...this.query.sessionParams(), data: this.day() }));
  readonly genres = computed(() => {
    const genres = this.watchlistPage
      ? [...new Set(this.savedMovies().flatMap(movie => movie.genres))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
      : this.store.genres();
    return genres.map(value => ({ value, label: value }));
  });
  readonly genre = computed(() => this.watchlistPage ? this.query.param('genero') ?? '' : this.query.genre());
  private readonly sessions = computed(() => this.allMovies
    ? futureFilmSessions(this.store.schedule()?.sessions ?? [], this.store.now())
    : this.store.sessionsByDate().get(this.day()) ?? []);
  readonly movies = computed(() => movieResults(this.watchlistPage ? this.savedMovies() : this.store.schedule()?.movies ?? [],
    this.sessions(), {
    ...this.query.sessionFilters(), cinemaId: this.query.cinema(), query: this.query.search(),
    genre: this.genre(), sort: this.query.sort(), descending: this.query.descending(),
  }));
  readonly quickResult = computed(() => this.movies().find(result => result.movie.id === this.quickMovie()));
  readonly future = computed(() => this.query.day() > (this.store.schedule()?.update.coverage.end ?? this.query.day()));
  readonly chips = computed(() => {
    const label = LANGUAGE_OPTIONS.find(option => option.value === this.query.language())?.label;
    return [
      { key: 'q', label: this.query.search().trim() },
      { key: 'cinema', label: this.store.cinemaById().get(this.query.cinema())?.shortName },
      { key: 'genero', label: this.genre() },
      { key: 'idioma', label },
      { key: 'formato', label: this.query.format() },
    ].filter(chip => chip.label);
  });

  constructor() {
    if (this.watchlistPage) effect(() => {
      const day = this.day();
      if (day !== this.query.day()) this.query.change({ data: day }, true);
    });
  }

  clear(): void {
    this.query.clearSessionFilters({ q: null, cinema: null, genero: null, ordem: null, direcao: null });
  }

  movieParams(result: MovieResult) {
    if (!this.allMovies) return this.sessionParams();
    return result.sessions.length ? { data: recifeDate(result.sessions[0].startsAt) } : {};
  }

  removeFilter(key: string): void {
    this.query.change({ [key]: null });
  }
}
