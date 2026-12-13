import { afterNextRender, ChangeDetectionStrategy, Component, computed, effect, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { LucideCalendarDays, LucideChevronLeft, LucideChevronRight } from '@lucide/angular';
import { dayLabel, longDay, shortDay } from '../../core/utils/dates';

@Component({
  selector: 'cine-date-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideCalendarDays, LucideChevronLeft, LucideChevronRight],
  template: `
    <div class="date-header">
      <h2><svg lucideCalendarDays [size]="17" aria-hidden="true"></svg> Selecione uma data</h2>
      <div class="date-arrows">
        <button type="button" class="icon-button" aria-label="Ver datas anteriores" [disabled]="!canBack()" (click)="scroll(-1)"><svg lucideChevronLeft [size]="17" aria-hidden="true"></svg></button>
        <button type="button" class="icon-button" aria-label="Ver mais datas" [disabled]="!canForward()" (click)="scroll(1)"><svg lucideChevronRight [size]="17" aria-hidden="true"></svg></button>
      </div>
    </div>
    <div class="date-track" #track role="group" (scroll)="checkOverflow()" aria-label="Datas da programação">
      @for (day of options(); track day.value) {
        <button type="button" class="date-button" [class.selected]="day.value === selected()" [attr.data-day]="day.value"
          [attr.aria-pressed]="day.value === selected()" [attr.aria-label]="day.label + ', ' + day.full"
          (click)="choose.emit(day.value)">
          <span>{{ day.label }}</span>
          <strong>{{ day.short }}</strong>
        </button>
      }
    </div>
  `,
})
export class DatePicker {
  readonly days = input.required<string[]>();
  readonly selected = input.required<string>();
  readonly today = input.required<string>();
  readonly choose = output<string>();
  private readonly track = viewChild<ElementRef<HTMLElement>>('track');
  readonly canBack = signal(false);
  readonly canForward = signal(false);
  readonly options = computed(() => this.days().map(value => ({
    value, label: dayLabel(value, this.today()), short: shortDay(value), full: longDay(value),
  })));

  constructor() {
    afterNextRender(() => this.checkOverflow());
    effect(onCleanup => {
      const row = this.track()?.nativeElement;
      const day = this.selected();
      this.options();
      if (!row) return;
      const frame = requestAnimationFrame(() => {
        const active = row.querySelector<HTMLElement>('[data-day="' + day + '"]');
        if (active) {
          const button = active.getBoundingClientRect();
          const bounds = row.getBoundingClientRect();
          if (button.left < bounds.left) row.scrollLeft += button.left - bounds.left - 3;
          else if (button.right > bounds.right) row.scrollLeft += button.right - bounds.right + 3;
        }
        this.checkOverflow();
      });
      const observer = new ResizeObserver(() => this.checkOverflow());
      observer.observe(row);
      onCleanup(() => { cancelAnimationFrame(frame); observer.disconnect(); });
    });
  }

  checkOverflow(): void {
    const row = this.track()?.nativeElement;
    if (!row) return;
    this.canBack.set(row.scrollLeft > 1);
    this.canForward.set(row.scrollLeft + row.clientWidth < row.scrollWidth - 1);
  }

  scroll(direction: number): void {
    const row = this.track()?.nativeElement;
    if (!row) return;
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: reducedMotion ? 'instant' : 'smooth' });
  }
}
