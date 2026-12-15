const minute = 60_000;
const day = 24 * 60 * minute;

export const grace = 28 * minute;
export const retryInterval = 45 * minute;
export const maxAttempts = 3;

// Horários em UTC, três horas à frente do Recife.
const groups = [
  { cron: '17 13 * * 0-3,5-6', days: [0, 1, 2, 3, 5, 6], hours: [13] },
  { cron: '17 21 * * 2-4', days: [2, 3, 4], hours: [21] },
  { cron: '17 17 * * 3', days: [3], hours: [17] },
  { cron: '17 11,15 * * 4', days: [4], hours: [11, 15] },
] as const;
export const schedules = groups.map(group => group.cron);

export interface Slot {
  id: string;
  time: number;
}

export function latestSlot(at: number, cron?: string): Slot {
  if (!Number.isFinite(at)) throw new Error('Data de execução inválida');
  const applicable = cron ? groups.filter(group => group.cron === cron) : groups;
  if (!applicable.length) throw new Error('Cron da coleta não reconhecido');
  const midnight = Math.floor(at / day) * day;
  for (let offset = 0; offset <= 7; offset++) {
    const start = midnight - offset * day;
    const weekday = new Date(start).getUTCDay();
    const times = applicable.flatMap(group => (group.days as readonly number[]).includes(weekday)
      ? group.hours.map(hour => start + (hour * 60 + 17) * minute) : []);
    const time = Math.max(...times.filter(time => time <= at));
    if (Number.isFinite(time)) return { id: new Date(time).toISOString(), time };
  }
  throw new Error('Horário programado não encontrado');
}

export function slotById(id: string): Slot {
  const slot = latestSlot(Date.parse(id));
  if (slot.id !== id) throw new Error('Identificador do horário programado inválido');
  return slot;
}
