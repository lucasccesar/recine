import { ChangeDetectionStrategy, Component, computed, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { LucideArrowLeft, LucideArrowUpRight, LucideBuilding2, LucideMapPin } from '@lucide/angular';
import { ProgrammingStore } from '../../core/services/programming-store';
import { ScheduleQuery } from '../../core/services/schedule-query';
import { movieResults } from '../../core/utils/programming';
import { DatePicker } from '../../shared/components/date-picker';
import { SessionFilters } from '../../shared/components/filters';
import { Poster, Rating } from '../../shared/components/poster';
import { SessionGroup } from '../../shared/components/session-group';
import { Share } from '../../shared/components/share';
import { Empty, LoadError, Loading, UpdateIndicator } from '../../shared/components/states';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ScheduleQuery],
  imports: [
    RouterLink, LucideArrowLeft, LucideArrowUpRight, LucideBuilding2, LucideMapPin, DatePicker, SessionFilters,
    Poster, Rating, SessionGroup, Share, Empty, LoadError, Loading, UpdateIndicator,
  ],
  templateUrl: './cinema.html',
})
export class CinemaPage {
  readonly store = inject(ProgrammingStore);
  readonly query = inject(ScheduleQuery);
  private readonly title = inject(Title);
  readonly cinema = computed(() => this.store.cinemaById().get(this.query.id().get('id') ?? ''));
  readonly unannounced = computed(() => this.query.day() > (this.store.schedule()?.update.coverage.end ?? this.query.day()));
  readonly results = computed(() => movieResults(this.store.schedule()?.movies ?? [], this.query.onDay(), {
    ...this.query.sessionFilters(), cinemaId: this.cinema()?.id,
  }));

  constructor() {
    effect(() => {
      const cinema = this.cinema();
      if (cinema) this.title.setTitle(cinema.name + ' · Recine');
      else if (this.store.schedule()) this.title.setTitle('Cinema não encontrado · Recine');
    });
  }
}
