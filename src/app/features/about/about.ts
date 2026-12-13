import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight, LucideClapperboard } from '@lucide/angular';
import { ProgrammingStore } from '../../core/services/programming-store';
import { LoadError, Loading, UpdateIndicator } from '../../shared/components/states';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideArrowRight, LucideClapperboard, RouterLink, LoadError, Loading, UpdateIndicator],
  template: `
    <div class="container-page interior">
      <div class="page-heading about-heading">
        <span class="card-icon"><svg lucideClapperboard [size]="26" aria-hidden="true"></svg></span>
        <h1>Sobre o Recine</h1>
        <p>O Recine reúne a programação dos cinemas do Recife para ajudar você a escolher um filme e encontrar uma sessão por data, cinema, idioma ou formato.</p>
      </div>
      <div class="about-layout">
        <div class="about-copy">
          <section class="about-section">
            <h2>Fontes e atualização</h2>
            @if (store.schedule()?.update?.mock) {
              <p>Nesta versão, a programação é simulada. O catálogo local é regenerado durante o desenvolvimento, com base na data atual do Recife.</p>
              <p>Na integração futura, a programação virá do Ingresso.com e da Velox Tickets, com atualizações periódicas. O horário da última atualização ficará visível junto à programação.</p>
            } @else if (store.schedule()) {
              <p>A programação reúne dados do Ingresso.com e da Velox Tickets. O horário de cada atualização é exibido junto à programação.</p>
            } @else {
              <p>O horário da última atualização aparece junto à programação quando o catálogo está disponível.</p>
            }
            <cine-update />
          </section>
          <section class="about-section">
            <h2>Ingressos e alterações de horário</h2>
            <p>O Recine não comercializa ingressos. Quando há um link de compra, ele leva ao site do fornecedor. Os horários, preços e condições de venda podem mudar. Confirme os detalhes com o cinema antes de sair.</p>
          </section>
          <section class="about-section">
            <h2>Créditos dos filmes</h2>
            <a href="https://www.themoviedb.org" target="_blank" rel="noopener noreferrer">
              <img class="tmdb-credit" src="images/tmdb.svg" width="52" height="38" alt="TMDB">
            </a>
            <p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          </section>
        </div>
        <section class="about-venues">
          <h2>Cinemas abrangidos</h2>
          @if (store.error()) { <cine-load-error /> }
          @else if (!store.schedule()) { <cine-loading /> }
          @else {
            <ul>
              @for (cinema of store.schedule()?.cinemas; track cinema.id) {
                <li><a [routerLink]="['/cinemas', cinema.id]">{{ cinema.name }}</a></li>
              }
            </ul>
          }
          <a class="text-button" routerLink="/cinemas">Ver todos os cinemas <svg lucideArrowRight [size]="16" aria-hidden="true"></svg></a>
        </section>
      </div>
    </div>
  `,
})
export class About { readonly store = inject(ProgrammingStore); }
