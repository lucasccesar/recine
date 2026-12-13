import { computed, inject, Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { FORMATS, LANGUAGES } from '../models/schedule';
import { dateChoices, isDateKey } from '../utils/dates';
import { SortOrder } from '../utils/programming';
import { ProgrammingStore } from './programming-store';

@Injectable()
export class ScheduleQuery {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly store = inject(ProgrammingStore);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  readonly id = toSignal(this.route.paramMap, { initialValue: this.route.snapshot.paramMap });
  readonly day = computed(() => {
    const requested = this.params().get('data');
    return requested && isDateKey(requested) ? requested : this.store.today();
  });
  readonly days = computed(() => {
    const schedule = this.store.schedule();
    const today = this.store.today();
    const selected = this.day();
    const announced = schedule?.update.dates;
    if (!announced) return dateChoices(today, schedule?.update.coverage.end, selected);
    return [...new Set([today, ...announced.filter(date => date >= today), selected])].sort();
  });
  readonly search = computed(() => this.params().get('q') ?? '');
  readonly cinema = computed(() => {
    const id = this.params().get('cinema') ?? '';
    return this.store.cinemaById().has(id) ? id : '';
  });
  readonly genre = computed(() => {
    const genre = this.params().get('genero') ?? '';
    return this.store.genres().includes(genre) ? genre : '';
  });
  readonly language = computed(() => {
    const code = this.params().get('idioma') ?? '';
    return Object.hasOwn(LANGUAGES, code) ? code : '';
  });
  readonly format = computed(() => {
    const code = this.params().get('formato') ?? '';
    return FORMATS.find(format => format === code) ?? '';
  });
  readonly category = computed(() => {
    const category = this.params().get('categoria');
    return category === 'comercial' || category === 'cultural' ? category : '';
  });
  readonly sort = computed<SortOrder>(() => this.param('ordem') === 'titulo' ? 'titulo' : 'lancamento');
  readonly descending = computed(() => this.param('direcao') !== 'asc');
  readonly onDay = computed(() => this.store.sessionsByDate().get(this.day()) ?? []);
  readonly sessionFilters = computed(() => ({
    language: this.language(), format: this.format(),
  }));
  readonly sessionParams = computed<Params>(() => ({
    data: this.day(), idioma: this.language() || null, formato: this.format() || null,
  }));

  change(params: Params, replaceUrl = false): void {
    void this.router.navigate([], {
      relativeTo: this.route, queryParams: params, queryParamsHandling: 'merge', replaceUrl, preserveFragment: true,
    });
  }

  param(name: string): string | null {
    return this.params().get(name);
  }

  clearSessionFilters(additional: Params = {}): void {
    this.change({ ...additional, idioma: null, formato: null });
  }
}
