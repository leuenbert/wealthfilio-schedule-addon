import { type Language, type Translate, currentLanguage, intlLocale, translate } from '../i18n/translate';
import type { ISODate, Recurrence } from './recurrence';

// 2023-01-01 was a Sunday, so day `d` of that month is weekday `d - 1`.
const sample = (day: number, month = 0) => new Date(Date.UTC(2023, month, day + 1, 12));

/** A weekday's name, 0 = Sunday. */
export const weekdayName = (day: number, style: 'long' | 'short', language: Language = currentLanguage()) =>
  new Intl.DateTimeFormat(intlLocale(language), { weekday: style, timeZone: 'UTC' }).format(sample(day));

/** A month's name, 0 = January. */
export const monthName = (month: number, language: Language = currentLanguage()) =>
  new Intl.DateTimeFormat(intlLocale(language), { month: 'long', timeZone: 'UTC' }).format(sample(0, month));

export const nthKey = (week: 1 | 2 | 3 | 4 | -1) => (week === -1 ? 'last' : String(week));

const list = (items: string[], language: Language) =>
  new Intl.ListFormat(intlLocale(language), { type: 'conjunction' }).format(items);

export function describeRecurrence(
  rule: Recurrence,
  start: ISODate,
  t: Translate = translate,
  language: Language = currentLanguage(),
): string {
  // A separate key for 1, because "every 1 days" reads differently from "every day" even
  // in languages whose plural rules don't tell them apart.
  const every =
    rule.every === 1 ? t(`describe.every.${rule.unit}`) : t(`describe.every.${rule.unit}s`, { count: rule.every });
  const parts = { every, on: '', in: '' };
  if (rule.unit === 'week') {
    const days = [...rule.weekdays]
      .sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
      .map((day) => weekdayName(day, 'short', language));
    parts.on = t('describe.onWeekdays', { days: list(days, language) });
  }
  if (rule.unit === 'month' || rule.unit === 'year')
    parts.on = rule.nth
      ? t(`describe.nth.${nthKey(rule.nth.week)}`, {
          weekday: weekdayName(rule.nth.weekday, 'long', language),
          context: rule.nth.weekday,
        })
      : t('describe.onDays', {
          days: list(
            [...rule.monthDays]
              .sort((a, b) => a - b)
              .map((day) => (day === 31 ? t('describe.lastDay') : t('describe.day', { day }))),
            language,
          ),
        });
  if (rule.unit === 'year') parts.in = t('describe.inMonth', { month: monthName(Number(start.slice(5, 7)) - 1, language) });

  let text = t('describe.sentence', parts).replace(/\s+/g, ' ').trim();
  if (rule.end.kind === 'on') text = t('describe.withEnd', { text, end: t('describe.until', { date: rule.end.date }) });
  if (rule.end.kind === 'after')
    text = t('describe.withEnd', { text, end: t('describe.times', { count: rule.end.count }) });
  return text;
}
