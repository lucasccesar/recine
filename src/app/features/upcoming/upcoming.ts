import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowUpRight, LucideCalendarDays, LucideChevronDown } from '@lucide/angular';
import { ProgrammingStore } from '../../core/services/programming-store';
import { ScheduleQuery } from '../../core/services/schedule-query';
import { dayLabel, longDay, recifeDate } from '../../core/utils/dates';
import { groupBy, upcomingSessions } from '../../core/utils/programming';
import { Poster } from '../../shared/components/poster';
import { SessionGroup } from '../../shared/components/session-group';
import { Empty, LoadError, Loading, UpdateIndicator } from '../../shared/components/states';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ScheduleQuery],
  imports: [
    RouterLink, LucideArrowUpRight, LucideCalendarDays, LucideChevronDown, Poster, SessionGroup, Empty, LoadError, Loading, UpdateIndicator,
  ],
  templateUrl: './upcoming.html',
})
export class Upcoming {
  readonly store = inject(ProgrammingStore);
  readonly query = inject(ScheduleQuery);
  readonly presales = computed(() => this.query.param('tipo') === 'pre-venda');
  readonly open = signal<ReadonlySet<string>>(new Set());
  readonly days = computed(() => {
    const now = this.store.now();
    const upcoming = upcomingSessions(this.store.schedule()?.sessions ?? [], now)
      .filter(show => !this.presales() || show.preSale || show.status === 'pre-venda');
    return [...groupBy(upcoming, show => recifeDate(show.startsAt))].map(([date, shows]) => ({
      date, label: dayLabel(date, this.store.today()), fullDate: longDay(date), total: shows.length,
      movies: [...groupBy(shows, show => show.movieId)].map(([movieId, sessions]) => ({
        movieId, movie: this.store.movieById().get(movieId), count: sessions.length,
        presale: sessions.some(show => show.preSale || show.status === 'pre-venda'),
        venues: [...groupBy(sessions, show => show.cinemaId)].map(([cinemaId, rows]) => ({
          cinemaId, cinema: this.store.cinemaById().get(cinemaId), sessions: rows,
        })),
      })),
    }));
  });

  toggleDetails(event: Event, key: string): void {
    const expanded = (event.currentTarget as HTMLDetailsElement).open;
    this.open.update(previous => {
      const next = new Set(previous);
      if (expanded) next.add(key);
      else next.delete(key);
      return next;
    });
  }
}
