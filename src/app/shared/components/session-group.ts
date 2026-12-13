import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { Params, RouterLink } from '@angular/router';
import { LucideArrowUpRight, LucideMapPin } from '@lucide/angular';
import { Format, LANGUAGES, Language, Session } from '../../core/models/schedule';
import { recifeTime } from '../../core/utils/dates';
import { groupBy, sessionState, SessionState, timeOrder } from '../../core/utils/programming';

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const labels: Record<SessionState, string> = {
  available: '', presale: 'Pré-venda', unavailable: 'Indisponível', started: 'Já iniciada', ended: 'Encerrada', unknown: '',
};

@Component({
  selector: 'cine-language',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="session-tag">{{ labels[value()] }}</span>`,
})
export class LanguageTag {
  readonly value = input.required<Language>();
  readonly labels = LANGUAGES;
}

@Component({
  selector: 'cine-format',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="session-tag format-tag">{{ value() }}</span>`,
})
export class FormatTag { readonly value = input.required<Format>(); }

@Component({
  selector: 'cine-session-time',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideArrowUpRight],
  template: `
    <div class="session-slot" [attr.data-state]="state()">
      @if (canBook()) {
        <a [href]="session().bookingUrl" target="_blank" rel="noopener noreferrer" class="session-clock"
          [attr.aria-label]="'Comprar ingresso para a sessão das ' + time() + ' (nova aba)'">
          <time [attr.datetime]="session().startsAt">{{ time() }}</time> <svg lucideArrowUpRight [size]="13" aria-hidden="true"></svg>
        </a>
      } @else {
        <time class="session-clock" [attr.datetime]="session().startsAt">{{ time() }}</time>
      }
      @if (label()) { <span class="session-state">{{ label() }}</span> }
      @if (price()) { <span class="session-price">{{ price() }}</span> }
    </div>
  `,
})
export class SessionTime {
  readonly session = input.required<Session>();
  readonly now = input.required<number>();
  readonly duration = input<number>();
  readonly mock = input.required<boolean>();
  readonly state = computed(() => sessionState(this.session(), this.now(), this.duration()));
  readonly time = computed(() => recifeTime(this.session().startsAt));
  readonly label = computed(() => labels[this.state()]);
  readonly canBook = computed(() => !this.mock() && this.session().bookingUrl
    && (this.state() === 'available' || this.state() === 'presale' || this.state() === 'unknown'));
  readonly price = computed(() => {
    const value = this.session().price;
    return value === undefined ? '' : value === 0 ? 'Gratuita' : money.format(value);
  });
}

@Component({
  selector: 'cine-session-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormatTag, LanguageTag, SessionTime, LucideArrowUpRight, LucideMapPin, RouterLink],
  template: `
    <section class="session-group">
      @if (title()) {
        <div class="session-group-heading">
          <div>
            <h3>
              @if (link().length) {
                <a [routerLink]="link()" [queryParams]="params()">{{ title() }} <svg lucideArrowUpRight [size]="15" aria-hidden="true"></svg></a>
              } @else { {{ title() }} }
            </h3>
            @if (subtitle()) { <p><svg lucideMapPin [size]="13" aria-hidden="true"></svg>{{ subtitle() }}</p> }
          </div>
          <span>{{ sessions().length }} {{ sessions().length === 1 ? 'sessão' : 'sessões' }}</span>
        </div>
      }
      @for (group of groups(); track group.key) {
        <div class="session-row">
          <div class="session-kind">
            @if (group.language || group.formats.length) {
              <div>
                @if (group.language) { <cine-language [value]="group.language" /> }
                @for (format of group.formats; track format) { <cine-format [value]="format" /> }
              </div>
            }
            @if (group.auditorium) { <span>{{ group.auditorium }}</span> }
          </div>
          <div class="session-times">
            @for (session of group.sessions; track session.id) {
              <cine-session-time [session]="session" [now]="now()" [duration]="duration()" [mock]="mock()" />
            }
          </div>
        </div>
      }
    </section>
  `,
})
export class SessionGroup {
  readonly title = input('');
  readonly subtitle = input('');
  readonly link = input<string[]>([]);
  readonly params = input<Params>({});
  readonly sessions = input.required<Session[]>();
  readonly now = input.required<number>();
  readonly mock = input.required<boolean>();
  readonly duration = input<number>();
  readonly groups = computed(() => [...groupBy(timeOrder(this.sessions()), row =>
    JSON.stringify([row.language, row.formats ?? row.format, row.auditorium])).entries()].map(([key, sessions]) => ({
      key, sessions, language: sessions[0].language, auditorium: sessions[0].auditorium,
      formats: sessions[0].formats ?? (sessions[0].format ? [sessions[0].format] : []),
    })));
}
