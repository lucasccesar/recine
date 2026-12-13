import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Search, SelectFilter } from './filters';

@Component({
  imports: [Search, SelectFilter],
  template: `
    <cine-search (searchChange)="queries.push($event)" />
    <cine-select-filter label="Formato" placeholder="Formato" [options]="formats"
      (selectionChange)="selections.push($event)" />
  `,
})
class FilterHost {
  readonly formats = [{ label: '2D', value: '2D' }];
  readonly queries: string[] = [];
  readonly selections: string[] = [];
}

describe('eventos dos filtros na interface', () => {
  it('emite apenas o valor da busca e da seleção com eventos nativos em propagação', () => {
    const fixture = TestBed.createComponent(FilterHost);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const search = root.querySelector<HTMLInputElement>('input')!;
    const select = root.querySelector<HTMLSelectElement>('select')!;
    search.value = 'maré';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.dispatchEvent(new Event('change', { bubbles: true }));
    select.value = '2D';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(fixture.componentInstance.queries).toEqual(['maré']);
    expect(fixture.componentInstance.selections).toEqual(['2D']);
  });
});
