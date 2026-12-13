import { afterRenderEffect, ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterOutlet } from '@angular/router';
import { filter } from 'rxjs';
import { ProgrammingStore } from '../core/services/programming-store';
import { Header } from './header';

@Component({
  selector: 'cine-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, Header],
  template: `
    <a class="skip-link" href="#conteudo" (click)="skip($event)">Pular para o conteúdo</a>
    <cine-header />
    <main id="conteudo" tabindex="-1"><router-outlet /></main>
  `,
})
export class App {
  private readonly store = inject(ProgrammingStore);
  private readonly router = inject(Router);
  private readonly pendingAnchor = signal('');

  constructor() {
    this.store.load();
    let previousPath: string | undefined;
    let previousFragment: string | null = null;
    this.router.events.pipe(filter(event => event instanceof NavigationEnd), takeUntilDestroyed()).subscribe(event => {
      const url = this.router.parseUrl(event.urlAfterRedirects);
      const path = url.root.children['primary']?.toString() ?? '';
      const changedPage = previousPath !== undefined && path !== previousPath;
      if (url.fragment && (changedPage || url.fragment !== previousFragment)) this.pendingAnchor.set(url.fragment);
      else if (!url.fragment) this.pendingAnchor.set('');
      if (changedPage && !url.fragment) {
        requestAnimationFrame(() => {
          window.scrollTo(0, 0);
          document.getElementById('conteudo')?.focus({ preventScroll: true });
        });
      }
      previousPath = path;
      previousFragment = url.fragment;
    });
    afterRenderEffect({
      write: () => {
        const fragment = this.pendingAnchor();
        if (!fragment || !this.store.schedule()) return;
        const anchor = document.getElementById(fragment);
        if (!anchor) return;
        anchor.scrollIntoView();
        anchor.focus({ preventScroll: true });
        this.pendingAnchor.set('');
      },
    });
  }

  skip(event: Event): void {
    event.preventDefault();
    document.getElementById('conteudo')?.focus();
  }
}
