import { describe, expect, it } from 'vitest';
import { type Recurrence, occurrences } from './recurrence';

const base: Recurrence = {
  unit: 'month', every: 1, weekdays: [], monthDays: [1], nth: null, weekend: 'keep', end: { kind: 'never' },
};
function dates(rule: Partial<Recurrence>, start: string, count: number) {
  const out: string[] = [];
  for (const { date } of occurrences({ ...base, ...rule }, start)) {
    out.push(date);
    if (out.length === count) break;
  }
  return out;
}

describe('occurrences', () => {
  it('repeats daily across a leap day', () =>
    expect(dates({ unit: 'day' }, '2028-02-28', 3)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01']));
  it('repeats every other week on chosen days', () =>
    expect(dates({ unit: 'week', every: 2, weekdays: [0, 1, 5] }, '2026-12-02', 5)).toEqual([
      '2026-12-04', '2026-12-06', '2026-12-14', '2026-12-18', '2026-12-20',
    ]));
  it('keeps month-end on the last day without drifting', () =>
    expect(dates({ monthDays: [31] }, '2027-01-31', 4)).toEqual([
      '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30',
    ]));
  it('does not repeat a day when several fall on the month end', () =>
    expect(dates({ monthDays: [30, 31] }, '2027-02-01', 3)).toEqual(['2027-02-28', '2027-03-30', '2027-03-31']));
  it('supports the first and last weekday of a month', () => {
    expect(dates({ nth: { week: 1, weekday: 1 } }, '2026-12-01', 2)).toEqual(['2026-12-07', '2027-01-04']);
    expect(dates({ nth: { week: -1, weekday: 5 } }, '2026-12-01', 2)).toEqual(['2026-12-25', '2027-01-29']);
  });
  it('repeats yearly from 29 February', () =>
    expect(dates({ unit: 'year', monthDays: [29] }, '2028-02-29', 5)).toEqual([
      '2028-02-29', '2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29',
    ]));
  it('moves weekend dates', () => {
    expect(dates({ weekend: 'before', monthDays: [5, 6] }, '2026-12-01', 2)).toEqual(['2026-12-04', '2026-12-04']);
    expect(dates({ weekend: 'after', monthDays: [6] }, '2026-12-01', 1)).toEqual(['2026-12-07']);
  });
  it('ends on a date or after a count', () => {
    expect(dates({ end: { kind: 'on', date: '2027-01-01' } }, '2026-12-01', 9)).toHaveLength(2);
    expect(dates({ end: { kind: 'after', count: 3 } }, '2026-12-01', 9)).toHaveLength(3);
  });
  it('yields nothing for an invalid rule instead of looping', () => {
    expect(dates({ every: 0 }, '2026-12-01', 1)).toEqual([]);
    expect(dates({ unit: 'week' }, '2026-12-01', 1)).toEqual([]);
  });
});
