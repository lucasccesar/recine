import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideBookmark, LucideClapperboard, LucideFilm, LucideInfo, LucideMapPin, LucideTicket } from '@lucide/angular';

@Component({
  selector: 'cine-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, LucideBookmark, LucideClapperboard, LucideFilm, LucideInfo, LucideMapPin, LucideTicket],
  template: `
    <header class="site-header">
      <div class="container-page header-inner">
        <a routerLink="/" class="brand" aria-label="Recine, início">
          <span class="brand-mark"><svg lucideTicket [size]="21" aria-hidden="true"></svg></span>
          <span>Recine</span>
        </a>
        <nav class="site-nav desktop-nav" aria-label="Navegação principal">
          <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="homeMatch" ariaCurrentWhenActive="page">Filmes</a>
          <a routerLink="/em-cartaz" routerLinkActive="active" ariaCurrentWhenActive="page">Em cartaz</a>
          <a routerLink="/quero-assistir" routerLinkActive="active" ariaCurrentWhenActive="page">Quero assistir</a>
          <a routerLink="/cinemas" routerLinkActive="active" ariaCurrentWhenActive="page">Cinemas</a>
          <a routerLink="/sobre" routerLinkActive="active" ariaCurrentWhenActive="page">Sobre</a>
        </nav>
        <span class="header-location"><svg lucideMapPin [size]="16" aria-hidden="true"></svg> Recife, PE</span>
      </div>
      <nav class="container-page mobile-nav" aria-label="Navegação principal">
        <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="homeMatch" ariaCurrentWhenActive="page" aria-label="Filmes"><svg lucideClapperboard [size]="22" aria-hidden="true"></svg></a>
        <a routerLink="/em-cartaz" routerLinkActive="active" ariaCurrentWhenActive="page" aria-label="Em cartaz"><svg lucideFilm [size]="22" aria-hidden="true"></svg></a>
        <a routerLink="/quero-assistir" routerLinkActive="active" ariaCurrentWhenActive="page" aria-label="Quero assistir"><svg lucideBookmark [size]="22" aria-hidden="true"></svg></a>
        <a routerLink="/cinemas" routerLinkActive="active" ariaCurrentWhenActive="page" aria-label="Cinemas"><svg lucideMapPin [size]="22" aria-hidden="true"></svg></a>
        <a routerLink="/sobre" routerLinkActive="active" ariaCurrentWhenActive="page" aria-label="Sobre"><svg lucideInfo [size]="22" aria-hidden="true"></svg></a>
      </nav>
    </header>
  `,
})
export class Header {
  readonly homeMatch = { paths: 'exact', queryParams: 'ignored', matrixParams: 'ignored', fragment: 'ignored' } as const;
}
