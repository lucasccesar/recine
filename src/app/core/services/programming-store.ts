import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, forkJoin, map, of, retry, switchMap, throwError } from 'rxjs';
import { Schedule } from '../models/schedule';
import { recifeDate } from '../utils/dates';
import { groupBy, timeOrder } from '../utils/programming';
import { validateSchedule } from '../utils/validate';

@Injectable({ providedIn: 'root' })
export class ProgrammingStore {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly data = signal<Schedule | null>(null);
  private readonly loadingState = signal(false);
  private readonly errorState = signal(false);
  private readonly clock = signal(Date.now());

  readonly schedule = this.data.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly now = this.clock.asReadonly();
  readonly today = computed(() => recifeDate(this.now()));
  readonly movieById = computed(() => new Map(this.schedule()?.movies.flatMap(movie =>
    [movie.id, ...movie.aliasIds ?? []].map(id => [id, movie] as const))));
  readonly cinemaById = computed(() => new Map(this.schedule()?.cinemas.map(cinema => [cinema.id, cinema])));
  readonly sessionsByDate = computed(() => groupBy(timeOrder(this.schedule()?.sessions ?? []), row => recifeDate(row.startsAt)));
  readonly genres = computed(() => [...new Set(this.schedule()?.movies.flatMap(movie => movie.genres))]
    .sort((left, right) => left.localeCompare(right, 'pt-BR')));

  constructor() {
    const tick = () => this.clock.set(Date.now());
    const timer = setInterval(tick, 15_000);
    document.addEventListener('visibilitychange', tick);
    this.destroyRef.onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    });
  }

  load(): void {
    if (this.loading() || this.schedule()) return;
    this.loadingState.set(true);
    this.errorState.set(false);
    this.http.get<{ snapshot?: unknown } | null>('data/real/current.json', { cache: 'no-cache' }).pipe(
      switchMap(pointer => {
        const snapshot = pointer?.snapshot;
        if (snapshot !== null && (typeof snapshot !== 'string'
          || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(snapshot))) {
          throw new Error('Referência inválida aos arquivos da programação');
        }
        const base = snapshot === null ? 'data/' : 'data/real/' + snapshot + '/';
        return forkJoin({
          movies: this.http.get<unknown>(base + 'filmes.json'),
          cinemas: this.http.get<unknown>(base + 'cinemas.json'),
          sessions: this.http.get<unknown>(base + 'sessoes.json'),
          update: this.http.get<unknown>(base + 'atualizacao.json'),
        }).pipe(map(files => {
          const schedule = validateSchedule(files);
          if (schedule.update.mock !== (snapshot === null)) throw new Error('Tipo de programação inesperado');
          return schedule;
        }));
      }),
      // A publicação pode trocar a edição entre a leitura do ponteiro e a dos arquivos.
      retry({ count: 1, delay: (error: unknown) => error instanceof HttpErrorResponse && error.status === 404
        ? of(null) : throwError(() => error) }),
      takeUntilDestroyed(this.destroyRef), finalize(() => this.loadingState.set(false)),
    ).subscribe({
      next: schedule => this.data.set(schedule),
      error: () => this.errorState.set(true),
    });
  }
}
