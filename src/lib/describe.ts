import type { ISODate, Recurrence } from './recurrence';

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const NTH = { 1: 'first', 2: 'second', 3: 'third', 4: 'fourth', [-1]: 'last' } as const;

const dayLabel = (day: number) => (day === 31 ? 'the last day' : `day ${day}`);

export function describeRecurrence(rule: Recurrence, start: ISODate): string {
  let text = rule.every === 1 ? `Every ${rule.unit}` : `Every ${rule.every} ${rule.unit}s`;
  if (rule.unit === 'week')
    text += ` on ${[...rule.weekdays]
      .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
      .map((day) => WEEKDAYS[day].slice(0, 3))
      .join(', ')}`;
  if (rule.unit === 'month' || rule.unit === 'year')
    text += rule.nth
      ? ` on the ${NTH[rule.nth.week]} ${WEEKDAYS[rule.nth.weekday]}`
      : ` on ${[...rule.monthDays].sort((a, b) => a - b).map(dayLabel).join(', ')}`;
  if (rule.unit === 'year') text += ` in ${MONTHS[Number(start.slice(5, 7)) - 1]}`;
  if (rule.end.kind === 'on') text += `, until ${rule.end.date}`;
  if (rule.end.kind === 'after') text += `, ${rule.end.count} times`;
  return text;
}
