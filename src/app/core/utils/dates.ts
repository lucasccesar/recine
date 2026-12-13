export const RECIFE = 'America/Recife';
const dateKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: RECIFE, year: 'numeric', month: '2-digit', day: '2-digit',
});
const hour = new Intl.DateTimeFormat('pt-BR', {
  timeZone: RECIFE, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
const weekday = new Intl.DateTimeFormat('pt-BR', { timeZone: RECIFE, weekday: 'long' });
const shortDate = new Intl.DateTimeFormat('pt-BR', { timeZone: RECIFE, day: 'numeric', month: 'short' });
const fullDate = new Intl.DateTimeFormat('pt-BR', { timeZone: RECIFE, dateStyle: 'long' });

export function recifeDate(value: Date | number | string = new Date()): string {
  const parts = dateKey.formatToParts(new Date(value));
  const year = parts.find(part => part.type === 'year')?.value.padStart(4, '0');
  const month = parts.find(part => part.type === 'month')?.value;
  const day = parts.find(part => part.type === 'day')?.value;
  return year + '-' + month + '-' + day;
}

export function calendarDate(key: string): Date {
  return new Date(key + 'T12:00:00Z');
}

export function isDateKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const date = calendarDate(key);
  return Number.isFinite(date.getTime()) && recifeDate(date) === key;
}

export function addDays(key: string, days: number): string {
  const date = calendarDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return recifeDate(date);
}

export function dateChoices(today: string, end?: string, selected?: string): string[] {
  const days = Array.from({ length: 14 }, (_, index) => addDays(today, index));
  const limit = addDays(today, 60);
  for (let date = addDays(today, 14); end && date <= end && date <= limit; date = addDays(date, 1)) {
    days.push(date);
  }
  if (selected && !days.includes(selected)) days.push(selected);
  return days.sort();
}

export function dayLabel(key: string, today: string): string {
  if (key === today) return 'Hoje';
  if (key === addDays(today, 1)) return 'Amanhã';
  const name = weekday.format(calendarDate(key)).replace('-feira', '');
  return name.slice(0, 1).toUpperCase() + name.slice(1);
}

export function shortDay(key: string): string {
  return shortDate.format(calendarDate(key)).replace(' de ', ' ').replace('.', '');
}

export function longDay(key: string): string {
  return fullDate.format(calendarDate(key));
}

export function recifeTime(value: string | number): string {
  return hour.format(new Date(value));
}
