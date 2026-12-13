import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { LucideCheck, LucideLink2 } from '@lucide/angular';
import { ScheduleQuery } from '../../core/services/schedule-query';

@Component({
  selector: 'cine-share',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideCheck, LucideLink2],
  template: `
    <div class="share-control">
      <button type="button" class="button-secondary" (click)="copy()">
        @if (copied()) { <svg lucideCheck [size]="16" aria-hidden="true"></svg> Link copiado }
        @else { <svg lucideLink2 [size]="16" aria-hidden="true"></svg> Compartilhar }
      </button>
      <span class="sr-only" role="status">{{ copied() ? 'Link copiado para a área de transferência.' : '' }}</span>
      @if (manual()) {
        <label class="share-manual">Copie o link <input readonly [value]="manual()" (focus)="$event.target.select()"></label>
      }
    </div>
  `,
})
export class Share {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly query = inject(ScheduleQuery);
  readonly copied = signal(false);
  readonly manual = signal('');

  async copy(): Promise<void> {
    const tree = this.router.createUrlTree([], {
      relativeTo: this.route, queryParams: this.query.sessionParams(), queryParamsHandling: 'merge', preserveFragment: true,
    });
    const url = new URL(this.location.prepareExternalUrl(this.router.serializeUrl(tree)), document.location.href).href;
    try {
      await navigator.clipboard.writeText(url);
      this.copied.set(true);
      this.manual.set('');
    } catch {
      this.copied.set(false);
      this.manual.set(url);
    }
  }
}
