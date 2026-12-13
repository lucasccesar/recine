import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { LucideChevronDown, LucideSearch, LucideSlidersHorizontal, LucideX } from '@lucide/angular';
import { FORMATS, LANGUAGES } from '../../core/models/schedule';
import { ScheduleQuery } from '../../core/services/schedule-query';

export interface FilterOption { value: string; label: string }

@Component({
  selector: 'cine-search',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideSearch, LucideX],
  template: `
    <div class="field">
      <label class="field-caption" for="movie-search">Buscar por filme</label>
      <div class="search">
        <svg lucideSearch [size]="18" aria-hidden="true"></svg>
        <input id="movie-search" type="search" placeholder="Título do filme" [value]="value()" (input)="searchChange.emit($event.target.value)" autocomplete="off">
        @if (value()) {
          <button type="button" class="clear-search" aria-label="Limpar busca" (click)="searchChange.emit('')"><svg lucideX [size]="16" aria-hidden="true"></svg></button>
        }
      </div>
    </div>
  `,
})
export class Search {
  readonly value = input('');
  readonly searchChange = output<string>();
}

@Component({
  selector: 'cine-select-filter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideChevronDown],
  template: `
    <label class="field">
      <span [class]="showCaption() ? 'field-caption' : 'sr-only'">{{ label() }}</span>
      <span class="select-filter" [class.has-selection]="value() && value() !== defaultValue()">
        <select #select (change)="selectionChange.emit(select.value)">
          @if (placeholder()) { <option value="" [selected]="!value()">{{ placeholder() }}</option> }
          @for (option of options(); track option.value) {
            <option [value]="option.value" [selected]="option.value === value()">{{ option.label }}</option>
          }
        </select>
        <svg lucideChevronDown [size]="15" aria-hidden="true"></svg>
      </span>
    </label>
  `,
})
export class SelectFilter {
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly showCaption = input(true);
  readonly value = input('');
  readonly defaultValue = input('');
  readonly options = input.required<FilterOption[]>();
  readonly selectionChange = output<string>();
}

export const LANGUAGE_OPTIONS = Object.entries(LANGUAGES).map(([value, label]) => ({ value, label }));
export const FORMAT_OPTIONS = FORMATS.map(value => ({ value, label: value }));

@Component({
  selector: 'cine-session-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SelectFilter, LucideSlidersHorizontal],
  template: `
    <div class="filter-bar detail-filters">
      <span class="filter-caption"><svg lucideSlidersHorizontal [size]="17" aria-hidden="true"></svg> Filtros</span>
      <cine-select-filter label="Idioma" placeholder="Todos" [options]="languages" [value]="query().language()" (selectionChange)="query().change({idioma: $event || null})" />
      <cine-select-filter label="Formato" placeholder="Todos" [options]="formats" [value]="query().format()" (selectionChange)="query().change({formato: $event || null})" />
      @if (query().language() || query().format()) {
        <button type="button" class="text-button" (click)="query().clearSessionFilters()">Limpar filtros</button>
      }
    </div>
  `,
})
export class SessionFilters {
  readonly query = input.required<ScheduleQuery>();
  readonly languages = LANGUAGE_OPTIONS;
  readonly formats = FORMAT_OPTIONS;
}
