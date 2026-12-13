import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ProgrammingStore } from '../../core/services/programming-store';
import { ScheduleQuery } from '../../core/services/schedule-query';
import { groupBy } from '../../core/utils/programming';
import { CinemaCard } from '../../shared/components/cinema-card';
import { DatePicker } from '../../shared/components/date-picker';
import { Empty, LoadError, Loading, UpdateIndicator } from '../../shared/components/states';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ScheduleQuery],
  imports: [CinemaCard, DatePicker, Empty, LoadError, Loading, UpdateIndicator],
  template: `
    <div class="container-page interior">
      <div class="page-heading"><h1>Cinemas do Recife</h1><p>Encontre uma sala perto de você e confira a programação de cada unidade.</p></div>
      @if (store.error()) { <cine-load-error /> }
      @else if (!store.schedule()) { <cine-loading /> }
      @else {
        <cine-update [noticesOnly]="true" />
        <section class="schedule-controls">
          <cine-date-picker [days]="query.days()" [selected]="query.day()" [today]="store.today()" (choose)="query.change({data: $event})" />
        </section>
        <div class="results-header cinema-results">
          <h2 aria-live="polite">{{ results().length }} {{ results().length === 1 ? 'cinema' : 'cinemas' }}</h2>
          <div class="segmented" aria-label="Categoria do cinema">
            @for (option of categories; track option.value) {
              <button type="button" [attr.aria-pressed]="query.category() === option.value"
                (click)="query.change({categoria: option.value || null})">{{ option.label }}</button>
            }
          </div>
        </div>
        @if (unannounced()) { <p class="mock-notice inline-note">Ainda não há programação publicada para essa data.</p> }
        @if (results().length) {
          <div class="cinema-grid">
            @for (row of results(); track row.cinema.id) {
              <cine-cinema-card [cinema]="row.cinema" [movies]="row.movies" [sessions]="row.sessions" [day]="query.day()" />
            }
          </div>
        } @else {
          <cine-empty title="Nenhum cinema nessa categoria" description="Selecione outra categoria para ver mais unidades." />
        }
      }
    </div>
  `,
})
export class Cinemas {
  readonly store = inject(ProgrammingStore);
  readonly query = inject(ScheduleQuery);
  readonly categories = [{ value: '', label: 'Todos' }, { value: 'comercial', label: 'Comerciais' }, { value: 'cultural', label: 'Culturais' }];
  readonly unannounced = computed(() => this.query.day() > (this.store.schedule()?.update.coverage.end ?? this.query.day()));
  readonly results = computed(() => {
    const byVenue = groupBy(this.query.onDay(), row => row.cinemaId);
    const category = this.query.category();
    return (this.store.schedule()?.cinemas ?? []).filter(cinema => !category || cinema.category === category).map(cinema => {
      const sessions = byVenue.get(cinema.id) ?? [];
      return { cinema, movies: new Set(sessions.map(row => row.movieId)).size, sessions: sessions.length };
    });
  });
}
