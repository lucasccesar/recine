import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideArrowRight, LucideBuilding2, LucideCalendarDays, LucideFilm, LucideMapPin } from '@lucide/angular';
import { Cinema } from '../../core/models/schedule';

@Component({
  selector: 'cine-cinema-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, LucideArrowRight, LucideBuilding2, LucideCalendarDays, LucideFilm, LucideMapPin],
  template: `
    <article class="cinema-card">
      <div class="cinema-card-top">
        <span class="card-icon"><svg lucideBuilding2 [size]="22" aria-hidden="true"></svg></span>
        <span class="category" [class.cultural]="cinema().category === 'cultural'">{{ cinema().category === 'cultural' ? 'Cultural' : 'Comercial' }}</span>
      </div>
      <h2>{{ cinema().name }}</h2>
      <p><svg lucideMapPin [size]="15" aria-hidden="true"></svg> {{ cinema().neighborhood }} · {{ cinema().address }}</p>
      <ul class="cinema-card-counts">
        <li><svg lucideFilm [size]="16" aria-hidden="true"></svg> {{ movies() }} {{ movies() === 1 ? 'filme' : 'filmes' }}</li>
        <li><svg lucideCalendarDays [size]="16" aria-hidden="true"></svg> {{ sessions() }} {{ sessions() === 1 ? 'sessão' : 'sessões' }}</li>
      </ul>
      <a class="movie-action" [routerLink]="['/cinemas', cinema().id]" [queryParams]="{data: day()}" [attr.aria-label]="'Ver programação de ' + cinema().name">
        Ver programação <svg class="action-arrow" lucideArrowRight [size]="16" aria-hidden="true"></svg>
      </a>
    </article>
  `,
})
export class CinemaCard {
  readonly cinema = input.required<Cinema>();
  readonly movies = input.required<number>();
  readonly sessions = input.required<number>();
  readonly day = input.required<string>();
}
