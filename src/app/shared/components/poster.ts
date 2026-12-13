import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { LucideClapperboard } from '@lucide/angular';
import { Movie, Rating as Classification } from '../../core/models/schedule';
import { posterCandidates } from '../../core/utils/programming';

@Component({
  selector: 'cine-poster',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideClapperboard],
  template: `
    <div class="poster">
      @if (image(); as source) {
        <img [src]="source" [alt]="decorative() ? '' : 'Pôster de ' + movie().title" width="360" height="540"
          [loading]="eager() ? 'eager' : 'lazy'" decoding="async" (error)="markFailed(source)">
      } @else {
        <div class="poster-fallback" [attr.role]="decorative() ? null : 'img'" [attr.aria-label]="decorative() ? null : 'Pôster indisponível para ' + movie().title">
          <svg lucideClapperboard [size]="38" aria-hidden="true"></svg><span aria-hidden="true">Pôster indisponível</span>
        </div>
      }
      <ng-content />
    </div>
  `,
})
export class Poster {
  readonly movie = input.required<Movie>();
  readonly eager = input(false);
  readonly decorative = input(false);
  private readonly failed = signal<ReadonlySet<string>>(new Set());
  readonly image = computed(() => posterCandidates(this.movie()).find(url => !this.failed().has(url)));

  markFailed(source: string): void {
    this.failed.update(failed => new Set([...failed, source]));
  }
}

@Component({
  selector: 'cine-rating',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (value(); as code) {
      <span class="rating" [attr.data-rating]="code" role="img" [attr.aria-label]="code === 'L' ? 'Classificação livre' : 'Classificação ' + code + ' anos'">{{ code }}</span>
    } @else {
      <span class="rating unknown" role="img" aria-label="Classificação não informada">–</span>
    }
  `,
})
export class Rating { readonly value = input<Classification>(); }
