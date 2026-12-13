import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight, LucideClapperboard } from '@lucide/angular';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideArrowRight, LucideClapperboard],
  template: `
    <div class="container-page interior">
      <section class="state-panel not-found">
        <span class="state-icon"><svg lucideClapperboard [size]="30" aria-hidden="true"></svg></span>
        <p class="section-kicker">Erro 404</p>
        <h1>Página não encontrada</h1>
        <p>Não encontramos a página que você tentou acessar.</p>
        <a routerLink="/" class="button-primary">Voltar para a programação <svg lucideArrowRight [size]="17" aria-hidden="true"></svg></a>
      </section>
    </div>
  `,
})
export class NotFound {}
