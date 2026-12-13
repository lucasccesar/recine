import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LucideBookmark } from '@lucide/angular';
import { Movie } from '../../core/models/schedule';
import { Watchlist } from '../../core/services/watchlist';

@Component({
  selector: 'cine-watchlist-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideBookmark],
  styles: ':host { display: contents; }',
  template: `
    @if (saved() || watchlist.canSave(movie())) {
      <button type="button" class="button-secondary watchlist-button" [attr.aria-pressed]="saved()"
        [attr.aria-label]="'Quero assistir: ' + movie().title" [title]="saved() ? 'Remover da lista' : 'Adicionar à lista'"
        (click)="watchlist.toggle(movie())">
        <svg lucideBookmark [size]="16" aria-hidden="true"></svg>
      </button>
    }
  `,
})
export class WatchlistButton {
  readonly movie = input.required<Movie>();
  protected readonly watchlist = inject(Watchlist);
  protected readonly saved = computed(() => this.watchlist.has(this.movie()));
}
