import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { LucideArrowRight, LucideClock3, LucideMapPin } from '@lucide/angular';
import { Cinema } from '../../core/models/schedule';
import { longDay, recifeDate } from '../../core/utils/dates';
import { filmLinks, MovieResult } from '../../core/utils/programming';
import { Poster, Rating } from './poster';
import { WatchlistButton } from './watchlist-button';

@Component({
  selector: 'cine-movie-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Poster, Rating, RouterLink, LucideArrowRight, LucideClock3, LucideMapPin, WatchlistButton],
  template: `
    <article class="movie-card">
      <a class="movie-link" [routerLink]="['/filmes', movie().id]" [queryParams]="params()">
        <cine-poster [movie]="movie()" [eager]="eager()" [decorative]="true">
          <div class="poster-badges">
            @if (presale() || movie().isRerelease) {
              <div class="film-badges">
                @if (presale()) { <span class="presale-badge">Pré-venda</span> }
                @if (movie().isRerelease) { <span class="rerelease-badge">Relançamento</span> }
              </div>
            }
            <cine-rating [value]="movie().classification" />
          </div>
        </cine-poster>
        <h3>{{ movie().title }}</h3>
      </a>
      <div class="movie-meta">
        <span>{{ movie().genres[0] || 'Gênero não informado' }}</span>
        @if (movie().durationMinutes; as duration) { <span class="meta-separator" aria-hidden="true"></span><span>{{ duration }} min</span> }
      </div>
      @if (showNextSession() && nextSession(); as session) {
        <p class="movie-next-session">Próxima sessão: <time [attr.datetime]="session.date">{{ session.label }}</time></p>
      } @else if (showNextSession()) {
        <p class="movie-next-session">Sem sessões futuras</p>
      }
      @if (result().sessions.length) {
        <div class="movie-location">
          <svg lucideMapPin [size]="15" aria-hidden="true"></svg>
          <div>
            <span>{{ cinemaNames()[0] || 'Cinema não informado' }}</span>
            @if (cinemaNames().length > 1) {
              <span class="extra-cinemas"> +{{ cinemaNames().length - 1 }} <span class="sr-only">{{ cinemaNames().length === 2 ? 'cinema' : 'cinemas' }}</span></span>
            }
          </div>
        </div>
      }
      <div class="movie-card-links">
        @if (links().imdb; as url) {
          <a class="button-secondary" [href]="url" target="_blank" rel="noopener noreferrer"
            [attr.aria-label]="movie().title + ' no IMDb (nova aba)'"><span class="imdb-mark">IMDb</span></a>
        }
        @if (links().letterboxd; as url) {
          <a class="button-secondary" [href]="url" target="_blank" rel="noopener noreferrer" title="Letterboxd"
            [attr.aria-label]="movie().title + ' no Letterboxd (nova aba)'">
            <span class="letterboxd-mark" aria-hidden="true"></span><span class="letterboxd-label">Letterboxd</span>
          </a>
        }
        <cine-watchlist-button [movie]="movie()" />
      </div>
      @if (showTimesButton()) {
        <button type="button" class="movie-action" [attr.aria-label]="'Ver horários de ' + movie().title"
          aria-haspopup="dialog" (click)="showTimes.emit()">
          <svg lucideClock3 [size]="16" aria-hidden="true"></svg> Ver horários <svg class="action-arrow" lucideArrowRight [size]="15" aria-hidden="true"></svg>
        </button>
      }
    </article>
  `,
})
export class MovieCard {
  readonly result = input.required<MovieResult>();
  readonly cinemas = input.required<Map<string, Cinema>>();
  readonly params = input<Params>({});
  readonly eager = input(false);
  readonly showTimesButton = input(true);
  readonly showNextSession = input(false);
  readonly showTimes = output<void>();
  readonly movie = computed(() => this.result().movie);
  readonly links = computed(() => filmLinks(this.movie()));
  readonly nextSession = computed(() => {
    const session = this.result().sessions[0];
    if (!session) return undefined;
    const date = recifeDate(session.startsAt);
    return { date, label: longDay(date) };
  });
  readonly presale = computed(() => this.result().sessions.some(row => row.preSale || row.status === 'pre-venda'));
  readonly cinemaNames = computed(() => this.result().cinemaIds.map(id => this.cinemas().get(id)?.shortName).filter(Boolean));
}
