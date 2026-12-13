import { Title } from '@angular/platform-browser';
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowDown, LucideArrowLeft, LucideArrowUpRight, LucideCalendarDays, LucideClock3, LucideStar } from '@lucide/angular';
import { ProgrammingStore } from '../../core/services/programming-store';
import { ScheduleQuery } from '../../core/services/schedule-query';
import { Watchlist } from '../../core/services/watchlist';
import { longDay } from '../../core/utils/dates';
import { filmLinks, filterSessions, groupBy, posterCandidates } from '../../core/utils/programming';
import { DatePicker } from '../../shared/components/date-picker';
import { SessionFilters } from '../../shared/components/filters';
import { Poster, Rating } from '../../shared/components/poster';
import { SessionGroup } from '../../shared/components/session-group';
import { Share } from '../../shared/components/share';
import { Empty, LoadError, Loading, UpdateIndicator } from '../../shared/components/states';
import { WatchlistButton } from '../../shared/components/watchlist-button';
import { MovieVideos } from './movie-videos';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ScheduleQuery],
  imports: [
    RouterLink, LucideArrowDown, LucideArrowLeft, LucideArrowUpRight, LucideCalendarDays, LucideClock3, LucideStar,
    DatePicker, SessionFilters, Poster, Rating, SessionGroup, Share, Empty, LoadError, Loading, UpdateIndicator, WatchlistButton, MovieVideos,
  ],
  templateUrl: './movie.html',
})
export class MoviePage {
  readonly store = inject(ProgrammingStore);
  readonly query = inject(ScheduleQuery);
  private readonly title = inject(Title);
  private readonly watchlist = inject(Watchlist);
  readonly movie = computed(() => {
    const id = this.query.id().get('id') ?? '';
    return this.store.movieById().get(id) ?? this.watchlist.movies().find(movie => movie.id === id || movie.aliasIds?.includes(id));
  });
  readonly links = computed(() => {
    const movie = this.movie();
    return movie ? filmLinks(movie) : {};
  });
  readonly failedImages = signal<ReadonlySet<string>>(new Set());
  readonly backdrop = computed(() => {
    const movie = this.movie();
    return movie && [movie.backdrop, ...posterCandidates(movie)].find(image => image && !this.failedImages().has(image));
  });
  readonly release = computed(() => {
    const date = this.movie()?.releaseDate;
    return date ? longDay(date) : '';
  });
  readonly score = computed(() => this.movie()?.score?.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
  readonly voteCount = computed(() => this.movie()?.voteCount?.toLocaleString('pt-BR'));
  readonly days = computed(() => {
    const movie = this.movie();
    if (!movie) return [];
    const today = this.store.today();
    const requested = this.query.day();
    return [...this.store.sessionsByDate()]
      .filter(([day, sessions]) => (day >= today || day === requested) && sessions.some(row => row.movieId === movie.id))
      .map(([day]) => day)
      .sort();
  });
  readonly selectedDay = computed(() => {
    const requested = this.query.day();
    return this.days().includes(requested) ? requested : this.days()[0] ?? requested;
  });
  readonly sessionParams = computed(() => ({ ...this.query.sessionParams(), data: this.selectedDay() }));
  private readonly shows = computed(() => (this.store.sessionsByDate().get(this.selectedDay()) ?? [])
    .filter(row => row.movieId === this.movie()?.id));
  readonly presale = computed(() => this.shows().some(row => row.preSale || row.status === 'pre-venda'));
  readonly groups = computed(() => {
    const filtered = filterSessions(this.shows(), this.query.sessionFilters());
    return [...groupBy(filtered, row => row.cinemaId)].map(([id, sessions]) => ({
      id, sessions, cinema: this.store.cinemaById().get(id),
    }));
  });

  markImageFailed(url: string): void {
    this.failedImages.update(images => new Set([...images, url]));
  }

  constructor() {
    effect(() => {
      const day = this.selectedDay();
      if (day !== this.query.day()) this.query.change({ data: day }, true);
    });
    effect(() => {
      const movie = this.movie();
      if (movie) this.title.setTitle(movie.title + ' · Recine');
      else if (this.store.schedule()) this.title.setTitle('Filme não encontrado · Recine');
    });
  }
}
