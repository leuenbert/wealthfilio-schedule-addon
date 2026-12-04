/** Calendar dates are `YYYY-MM-DD` strings, so time zones never shift them. */
export type ISODate = string;

export interface Recurrence {
  unit: 'day' | 'week' | 'month' | 'year';
  every: number;
  /** For `week`: 0 = Sunday … 6 = Saturday. */
  weekdays: number[];
  /** For `month` and `year`: days 1–31. Days past the month's end fall on its last day. */
  monthDays: number[];
  /** For `month` and `year`: replaces `monthDays`, e.g. the first Monday. -1 is the last. */
  nth: { week: 1 | 2 | 3 | 4 | -1; weekday: number } | null;
  /** For `month` and `year`: where a date that falls on a weekend moves to. */
  weekend: 'keep' | 'before' | 'after';
  end: { kind: 'never' } | { kind: 'on'; date: ISODate } | { kind: 'after'; count: number };
}

export interface Occurrence {
  /** The date before any weekend shift. Identifies the occurrence. */
  key: ISODate;
  date: ISODate;
}

const DAY = 86_400_000;
const parse = (date: ISODate) => new Date(`${date}T00:00:00Z`);
const format = (time: number): ISODate => new Date(time).toISOString().slice(0, 10);

export const addDays = (date: ISODate, days: number) => format(parse(date).getTime() + days * DAY);
export const weekdayOf = (date: ISODate) => parse(date).getUTCDay();
export const dayOf = (date: ISODate) => parse(date).getUTCDate();
export const isDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(parse(date).getTime());

/** `YYYY-MM-DDTHH:MM` in the user's own time zone. */
export type LocalTime = string;

export function localTime(at = new Date()): LocalTime {
  return new Date(
    Date.UTC(at.getFullYear(), at.getMonth(), at.getDate(), at.getHours(), at.getMinutes()),
  )
    .toISOString()
    .slice(0, 16);
}
export const today = (): ISODate => localTime().slice(0, 10);
export const isTime = (time: string) => /^\d{2}:\d{2}$/.test(time);

function daysInMonth(year: number, month: number, rule: Recurrence): number[] {
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  if (!rule.nth) {
    return [...new Set(rule.monthDays.map((day) => Math.min(day, last)))].sort((a, b) => a - b);
  }
  const { week, weekday } = rule.nth;
  if (week === -1) {
    const lastWeekday = new Date(Date.UTC(year, month, last)).getUTCDay();
    return [last - ((lastWeekday - weekday + 7) % 7)];
  }
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  return [1 + ((weekday - firstWeekday + 7) % 7) + (week - 1) * 7];
}

function* keys(rule: Recurrence, start: ISODate): Generator<ISODate> {
  if (rule.unit === 'day') {
    for (let date = start; ; date = addDays(date, rule.every)) yield date;
  }
  if (rule.unit === 'week') {
    // Weeks start on Monday, so a biweekly Monday–Friday rule keeps its days together.
    const offsets = rule.weekdays.map((day) => (day + 6) % 7).sort((a, b) => a - b);
    const monday = addDays(start, -((weekdayOf(start) + 6) % 7));
    for (let week = monday; ; week = addDays(week, 7 * rule.every)) {
      for (const offset of offsets) {
        const date = addDays(week, offset);
        if (date >= start) yield date;
      }
    }
  }
  const step = rule.unit === 'year' ? rule.every * 12 : rule.every;
  const first = parse(start);
  for (let month = first.getUTCMonth(); ; month += step) {
    const at = new Date(Date.UTC(first.getUTCFullYear(), month, 1));
    for (const day of daysInMonth(at.getUTCFullYear(), at.getUTCMonth(), rule)) {
      const date = format(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), day));
      if (date >= start) yield date;
    }
  }
}

function shiftWeekend(date: ISODate, rule: Recurrence): ISODate {
  const weekday = weekdayOf(date);
  const monthly = rule.unit === 'month' || rule.unit === 'year';
  if (!monthly || rule.weekend === 'keep' || (weekday !== 0 && weekday !== 6)) return date;
  if (rule.weekend === 'before') return addDays(date, weekday === 6 ? -1 : -2);
  return addDays(date, weekday === 6 ? 2 : 1);
}

export function validateRecurrence(rule: Recurrence): string | null {
  if (!Number.isInteger(rule.every) || rule.every < 1 || rule.every > 999)
    return 'Repeat every 1 to 999 days, weeks, months or years.';
  if (rule.unit === 'week' && !rule.weekdays.length) return 'Choose at least one weekday.';
  if ((rule.unit === 'month' || rule.unit === 'year') && !rule.nth && !rule.monthDays.length)
    return 'Choose at least one day of the month.';
  if (rule.end.kind === 'on' && !isDate(rule.end.date)) return 'Choose an end date.';
  if (rule.end.kind === 'after' && (!Number.isInteger(rule.end.count) || rule.end.count < 1))
    return 'Enter how many times to repeat.';
  return null;
}

/** Every occurrence in order. Endless unless the rule ends, so stop reading it yourself. */
export function* occurrences(rule: Recurrence, start: ISODate): Generator<Occurrence> {
  if (validateRecurrence(rule) || !isDate(start)) return;
  let count = 0;
  for (const key of keys(rule, start)) {
    if (rule.end.kind === 'on' && key > rule.end.date) return;
    if (rule.end.kind === 'after' && count++ >= rule.end.count) return;
    yield { key, date: shiftWeekend(key, rule) };
  }
}
