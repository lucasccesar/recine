import { afterNextRender, ChangeDetectionStrategy, Component, computed, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { LucideArrowRight, LucideX } from '@lucide/angular';
import { ProgrammingStore } from '../../core/services/programming-store';
import { longDay, recifeDate } from '../../core/utils/dates';
import { groupBy, MovieResult } from '../../core/utils/programming';
import { SessionGroup } from '../../shared/components/session-group';

@Component({
  selector: 'cine-quick-times',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideArrowRight, LucideX, SessionGroup],
  template: `
    <dialog #dialog class="quick-dialog" aria-labelledby="quick-title" (close)="closed.emit()">
      <div class="dialog-header">
        <div>
          <p class="section-kicker">Horários · {{ dateLabel() }}</p>
          <h2 id="quick-title">{{ result().movie.title }}</h2>
        </div>
        <button class="icon-button" type="button" aria-label="Fechar horários" (click)="dialog.close()" autofocus>
          <svg lucideX [size]="21" aria-hidden="true"></svg>
        </button>
      </div>
      <div class="dialog-content">
        @for (group of groups(); track group.id) {
          <cine-session-group [title]="group.cinema?.name ?? ''" [subtitle]="group.cinema?.neighborhood ?? ''"
            [link]="['/cinemas', group.id]" [params]="params()"
            [sessions]="group.sessions" [now]="store.now()" [mock]="store.schedule()?.update?.mock ?? true"
            [duration]="result().movie.durationMinutes" />
        }
      </div>
      <div class="dialog-footer">
        <a [routerLink]="['/filmes', result().movie.id]" [queryParams]="params()" fragment="sessoes"
          class="button-primary" (click)="dialog.close()">Detalhes e sessões <svg lucideArrowRight [size]="17" aria-hidden="true"></svg></a>
      </div>
    </dialog>
  `,
})
export class QuickTimes {
  readonly result = input.required<MovieResult>();
  readonly params = input.required<Params>();
  readonly closed = output<void>();
  readonly store = inject(ProgrammingStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  readonly dateLabel = computed(() => longDay(recifeDate(this.result().sessions[0].startsAt)));
  readonly groups = computed(() => [...groupBy(this.result().sessions, row => row.cinemaId)].map(([id, sessions]) => ({
    id, sessions, cinema: this.store.cinemaById().get(id),
  })));

  constructor() { afterNextRender(() => this.dialog().nativeElement.showModal()); }
}
