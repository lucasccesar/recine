import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAlertCircle, LucideArrowRight, LucideFilm, LucideInfo, LucideRefreshCw } from '@lucide/angular';
import { SOURCES } from '../../core/models/schedule';
import { ProgrammingStore } from '../../core/services/programming-store';
import { addDays, recifeDate, recifeTime } from '../../core/utils/dates';
import { updateState } from '../../core/utils/programming';

@Component({
  selector: 'cine-empty',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideFilm, LucideArrowRight, RouterLink],
  template: `
    <div class="state-panel">
      <span class="state-icon"><svg lucideFilm [size]="26" aria-hidden="true"></svg></span>
      @if (pageTitle()) { <h1>{{ title() }}</h1> }
      @else { <h2>{{ title() }}</h2> }
      <p>{{ description() }}</p>
      @if (link()) {
        <a class="button-primary" [routerLink]="link()">{{ actionLabel() }} <svg lucideArrowRight [size]="16" aria-hidden="true"></svg></a>
      } @else if (actionLabel()) {
        <button type="button" class="button-primary" (click)="action.emit()">{{ actionLabel() }}</button>
      }
    </div>
  `,
})
export class Empty {
  readonly title = input.required<string>();
  readonly description = input.required<string>();
  readonly pageTitle = input(false);
  readonly actionLabel = input('');
  readonly link = input('');
  readonly action = output<void>();
}

@Component({
  selector: 'cine-loading',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="sr-only" role="status">Carregando a programação…</p>
    @if (posters()) {
      <div class="movie-grid skeleton-list" aria-hidden="true">
        @for (number of [1, 2, 3, 4, 5]; track number) {
          <div><div class="skeleton skeleton-poster"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div></div>
        }
      </div>
    } @else {
      <div class="skeleton-rows" aria-hidden="true">
        @for (number of [1, 2, 3]; track number) { <div class="skeleton skeleton-row"></div> }
      </div>
    }
  `,
})
export class Loading { readonly posters = input(false); }

@Component({
  selector: 'cine-load-error',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAlertCircle, LucideRefreshCw],
  template: `
    <div class="state-panel" role="alert">
      <span class="state-icon"><svg lucideAlertCircle [size]="25" aria-hidden="true"></svg></span>
      <h2>Não foi possível carregar a programação</h2>
      <p>Houve uma falha ao ler o catálogo. Tente novamente em instantes.</p>
      <button type="button" class="button-primary" (click)="store.load()"><svg lucideRefreshCw [size]="16" aria-hidden="true"></svg> Tentar novamente</button>
    </div>
  `,
})
export class LoadError { readonly store = inject(ProgrammingStore); }

@Component({
  selector: 'cine-update',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAlertCircle, LucideInfo],
  template: `
    @if (info(); as update) {
      @if (!noticesOnly()) {
        <span class="update-line"><span class="status-dot" [class.stale]="stale()"></span> <span>Atualizado {{ stamp() }}</span></span>
      }
      @if (!compact() && sourceNames().length === 1) {
        <div class="update-notice" role="status">
          <svg lucideAlertCircle [size]="19" aria-hidden="true"></svg>
          <p>Os dados de {{ sourceNames()[0] }} podem estar desatualizados ou incompletos.</p>
        </div>
      }
      @if (update.mock && !compact() && showMock()) {
        <div class="mock-notice"><svg lucideInfo [size]="16" aria-hidden="true"></svg><span><strong>Programação simulada.</strong> Filmes e horários são fictícios.</span></div>
      }
    }
  `,
})
export class UpdateIndicator {
  readonly compact = input(false);
  readonly noticesOnly = input(false);
  readonly showMock = input(true);
  private readonly store = inject(ProgrammingStore);
  readonly info = computed(() => this.store.schedule()?.update);
  private readonly status = computed(() => {
    const update = this.info();
    return update && updateState(update, this.store.now(), this.store.today());
  });
  readonly stale = computed(() => this.status()?.stale ?? false);
  readonly sourceNames = computed(() => this.status()?.affectedSources.map(source => SOURCES[source]) ?? []);
  readonly stamp = computed(() => {
    const info = this.info();
    if (!info) return '';
    const date = recifeDate(info.updatedAt);
    const today = this.store.today();
    const day = date === today ? 'hoje' : date === addDays(today, -1) ? 'ontem' : date.split('-').reverse().join('/');
    return day + ' às ' + recifeTime(info.updatedAt);
  });
}
