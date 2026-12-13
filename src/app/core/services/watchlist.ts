import { DOCUMENT } from '@angular/common';
import { computed, DestroyRef, effect, inject, Injectable, signal } from '@angular/core';
import { Movie } from '../models/schedule';
import { futureFilmSessions, updateState } from '../utils/programming';
import { isMovie } from '../utils/validate';
import { ProgrammingStore } from './programming-store';

const STORAGE_KEY = 'recine.watchlist';

function sameMovie(movie: Movie, saved: Movie): boolean {
  return movie.id === saved.id || Boolean(movie.aliasIds?.includes(saved.id) || saved.aliasIds?.includes(movie.id));
}

@Injectable({ providedIn: 'root' })
export class Watchlist {
  private readonly browser = inject(DOCUMENT).defaultView;
  private readonly store = inject(ProgrammingStore);
  private readonly items = signal(this.read() ?? []);
  private readonly futureMovieIds = computed(() => new Set(
    futureFilmSessions(this.store.schedule()?.sessions ?? [], this.store.now()).map(session => session.movieId),
  ));
  readonly movies = this.items.asReadonly();

  constructor() {
    const sync = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY && event.key !== null) return;
      const stored = this.read();
      if (stored) this.items.set(stored);
    };
    this.browser?.addEventListener('storage', sync);
    inject(DestroyRef).onDestroy(() => this.browser?.removeEventListener('storage', sync));

    effect(() => {
      const current = this.items();
      const update = this.store.schedule()?.update;
      if (!current.length || !update || update.mock) return;

      const day = this.store.today();
      const { stale, affectedSources } = updateState(update, this.store.now(), day);
      if (stale || affectedSources.length || day < update.coverage.start) return;

      const next = current.filter(movie => this.canSave(movie));
      if (next.length < current.length) this.write(next);
    });
  }

  has(movie: Movie): boolean {
    return this.movies().some(saved => sameMovie(movie, saved));
  }

  canSave(movie: Movie): boolean {
    const catalog = this.store.movieById();
    const futureIds = this.futureMovieIds();
    return [movie.id, ...movie.aliasIds ?? []].some(id => futureIds.has(catalog.get(id)?.id ?? id));
  }

  toggle(movie: Movie): void {
    const current = this.items();
    if (this.has(movie)) this.write(current.filter(saved => !sameMovie(movie, saved)));
    else if (this.canSave(movie)) this.write([...current, movie]);
  }

  private write(next: Movie[]): void {
    this.items.set(next);
    try {
      this.browser?.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch { /* Keep the list available in this tab when browser storage is inaccessible. */ }
  }

  private read(): Movie[] | undefined {
    try {
      const raw = this.browser?.localStorage.getItem(STORAGE_KEY);
      const data: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(data) ? data.filter(isMovie) : [];
    } catch {
      return undefined;
    }
  }
}
