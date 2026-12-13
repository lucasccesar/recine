import { addDays, dateChoices, dayLabel, isDateKey, longDay, recifeDate, recifeTime } from './dates';

describe('datas da programação no Recife', () => {
  it('muda a data à meia-noite do Recife, mesmo quando o UTC já mudou', () => {
    expect(recifeDate('2026-12-13T02:59:59Z')).toBe('2026-12-12');
    expect(recifeDate('2026-12-13T03:00:00Z')).toBe('2026-12-13');
    expect(recifeTime('2026-12-13T02:59:00Z')).toBe('23:59');
  });

  it('valida as datas civis e atravessa viradas de mês e de ano', () => {
    expect(isDateKey('2028-02-29')).toBe(true);
    expect(isDateKey('2026-02-29')).toBe(false);
    expect(isDateKey('2026-12-32')).toBe(false);
    expect(isDateKey('12/12/2026')).toBe(false);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('oferece uma janela inicial, a cobertura divulgada e a data de um link direto', () => {
    const today = '2026-12-12';
    const days = dateChoices(today, '2026-12-28', '2026-11-30');
    expect(days).toHaveLength(18);
    expect(days[0]).toBe('2026-11-30');
    expect(days.at(-1)).toBe('2026-12-28');
    expect(dayLabel(today, today)).toBe('Hoje');
    expect(dayLabel(addDays(today, 1), today)).toBe('Amanhã');
    expect(longDay(today)).toContain('dezembro');
  });
});
