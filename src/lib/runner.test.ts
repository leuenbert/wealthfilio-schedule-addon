import type { ActivityImport, Quote } from '@wealthfolio/addon-sdk';
import { beforeEach, describe, expect, it } from 'vitest';
import { noteKey, Runner } from './runner';
import { type Schedule, pending } from './schedule';

/** Follows Wealthfolio's import rule: one activity per source ID and account. */
function fakeHost() {
  const stored = new Map<string, string>();
  const activities: ActivityImport[] = [];
  const host = {
    quotes: [] as Quote[],
    failNextWrite: false,
    requests: [] as string[],
    chart: { status: 404, body: '' },
  };
  const twin = (row: ActivityImport) =>
    activities.find((a) => a.accountId === row.accountId && a.sourceRecordId === row.sourceRecordId);
  const api = {
    storage: {
      get: async (key: string) => stored.get(key) ?? null,
      set: async (key: string, value: string) => {
        if (host.failNextWrite) {
          host.failNextWrite = false;
          throw new Error('disk full');
        }
        stored.set(key, value);
      },
    },
    activities: {
      checkImport: async (rows: ActivityImport[]) =>
        rows.map((row) => ({ ...row, duplicateOfId: twin(row) ? 'x' : undefined })),
      import: async (rows: ActivityImport[]) => {
        const fresh = rows.filter((row) => !twin(row));
        activities.push(...fresh);
        return { activities: rows, summary: { imported: fresh.length, duplicates: rows.length - fresh.length } };
      },
    },
    market: { searchTicker: async () => [] },
    quotes: { getHistory: async () => host.quotes },
    network: {
      request: async ({ url }: { url: string }) => {
        host.requests.push(url);
        return { headers: {}, ...host.chart };
      },
    },
  };
  return { api: api as never, activities, host, stored };
}

const schedule = (change: Partial<Schedule> = {}): Schedule => ({
  id: 's1', name: 'Salary', kind: 'deposit', accountId: 'a', toAccountId: '', currency: 'CHF',
  amount: 100, quantity: 0, fee: 0, asset: null, start: '2026-12-01', time: '00:00',
  rule: { unit: 'day', every: 1, weekdays: [], monthDays: [], nth: null, weekend: 'keep', end: { kind: 'never' } },
  review: false, paused: false, autoFrom: '', handledThrough: '', done: [], last: null, ...change,
});

let now = '2026-12-01T12:00';
let fake: ReturnType<typeof fakeHost>;
let runner: Runner;
beforeEach(() => {
  now = '2026-12-01T12:00';
  fake = fakeHost();
  runner = new Runner(fake.api, () => now);
});
const saved = () => runner.getSnapshot().schedules[0];

describe('Runner', () => {
  it('posts automatic schedules once and catches up on missed days', async () => {
    await runner.save(schedule());
    expect(await runner.run()).toEqual({ posted: 1, failed: 0 });
    expect(await runner.run()).toEqual({ posted: 0, failed: 0 });
    now = '2026-12-04T12:00';
    expect(await runner.run()).toEqual({ posted: 3, failed: 0 });
    expect(fake.activities.map((a) => a.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']);
    expect(saved()).toMatchObject({ handledThrough: '2026-12-04', done: [] });
  });

  it('never posts on its own when review is on', async () => {
    await runner.save(schedule({ review: true }));
    await runner.run();
    expect(fake.activities).toHaveLength(0);
    const [due] = pending(saved(), now);
    const draft = { date: '2026-12-01', time: '', amount: 120, quantity: 0, price: 0 };
    expect(await runner.post('s1', due, draft)).toBe('posted');
    expect(await runner.post('s1', due, draft)).toBeNull();
    expect(fake.activities).toMatchObject([{ amount: 120 }]);
  });

  it('leaves dates before the schedule was saved for review', async () => {
    now = '2026-12-03T12:00';
    await runner.save(schedule());
    await runner.run();
    expect(fake.activities.map((a) => a.date)).toEqual(['2026-12-03']);
    expect(pending(saved(), now).map((o) => o.key)).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('does not repost after a crash between posting and saving', async () => {
    await runner.save(schedule());
    fake.host.failNextWrite = true;
    expect((await runner.run()).failed).toBe(1);
    await runner.run();
    expect(fake.activities).toHaveLength(1);
    expect(saved().last?.status).toBe('existing');
  });

  it('does not bring back a deleted or skipped transaction', async () => {
    await runner.save(schedule());
    await runner.run();
    fake.activities.length = 0;
    await runner.run();
    expect(fake.activities).toHaveLength(0);
    now = '2026-12-02T12:00';
    await runner.skip('s1', { key: '2026-12-02', date: '2026-12-02' });
    await runner.run();
    expect(fake.activities).toHaveLength(0);
  });

  it('posts both sides of a transfer, and refuses to post half of one', async () => {
    await runner.save(schedule({ kind: 'transfer', toAccountId: 'b' }));
    await runner.run();
    expect(fake.activities.map((a) => [a.accountId, a.activityType])).toEqual([
      ['a', 'TRANSFER_OUT'], ['b', 'TRANSFER_IN'],
    ]);
    now = '2026-12-02T12:00';
    fake.activities.push({ accountId: 'a', sourceRecordId: 's1:2026-12-02' } as ActivityImport);
    expect((await runner.run()).failed).toBe(1);
    expect(fake.activities).toHaveLength(3);
  });

  it('falls back to the daily price in the major currency', async () => {
    await runner.save(schedule({
      kind: 'investment', currency: 'GBP', amount: 101, fee: 1,
      asset: { symbol: 'AZN', name: 'AZN', quoteCurrency: 'GBp', assetId: 'azn' },
      rule: { ...schedule().rule, end: { kind: 'after', count: 1 } },
    }));
    const quote = (timestamp: string, close: number) => ({ timestamp, close, currency: 'GBp' }) as Quote;
    fake.host.quotes = [quote('2026-11-30T00:00:00Z', 9000)];
    expect(await runner.run()).toEqual({ posted: 0, failed: 0 });
    expect(runner.getSnapshot().notes[noteKey('s1', '2026-12-01')]).toEqual({ key: 'notes.waitingForPrice' });
    now = '2026-12-02T12:00';
    fake.host.quotes.push(quote('2026-12-02T00:00:00Z', 5000));
    await runner.run();
    expect(fake.activities).toMatchObject([
      { date: '2026-12-02', unitPrice: 50, quantity: 2, amount: 101, fee: 1, currency: 'GBP' },
    ]);
  });

  const chart = (currency: string, bars: [string, number | null][]) => ({
    status: 200,
    body: JSON.stringify({
      chart: {
        result: [{
          meta: { currency },
          timestamp: bars.map(([at]) => new Date(at).getTime() / 1000),
          indicators: { quote: [{ open: bars.map(([, open]) => open) }] },
        }],
      },
    }),
  });
  const investment = () => schedule({
    kind: 'investment', currency: 'GBP', amount: 100, time: '15:30',
    asset: { symbol: 'AZN', name: 'AZN', quoteCurrency: 'GBp', exchangeMic: 'XLON' },
    rule: { ...schedule().rule, end: { kind: 'after', count: 1 } },
  });

  it('buys at the market price at the scheduled time', async () => {
    await runner.save(investment());
    now = '2026-12-01T15:29';
    await runner.run();
    expect(fake.host.requests).toHaveLength(0);
    now = '2026-12-01T18:00';
    fake.host.chart = chart('GBp', [['2026-12-01T15:30', null], ['2026-12-01T15:31', 5000], ['2026-12-01T15:32', 9000]]);
    await runner.run();
    expect(fake.host.requests[0]).toContain('/AZN.L?interval=1m&');
    expect(fake.activities).toMatchObject([
      { date: new Date('2026-12-01T15:31').toISOString(), unitPrice: 50, quantity: 2 },
    ]);
  });

  it('waits while the market is closed, without asking every minute', async () => {
    await runner.save(investment());
    // A daily price exists, but the exact one is still to come.
    fake.host.quotes = [{ timestamp: '2026-12-01', close: 40, currency: 'GBP' } as Quote];
    fake.host.chart = chart('GBp', []);
    now = '2026-12-01T15:30';
    await runner.run();
    now = '2026-12-01T15:31';
    await runner.run();
    expect(fake.host.requests).toHaveLength(1);
    expect(runner.getSnapshot().notes[noteKey('s1', '2026-12-01')]).toEqual({ key: 'notes.waitingForPrice' });
    now = '2026-12-02T09:00';
    fake.host.chart = chart('GBp', [['2026-12-02T08:00', 4000]]);
    await runner.run();
    expect(fake.activities).toMatchObject([{ unitPrice: 40, quantity: 2.5 }]);
  });

  it('never uses a price from a listing in another currency', async () => {
    await runner.save(investment());
    now = '2026-12-01T16:00';
    fake.host.chart = chart('USD', [['2026-12-01T15:30', 70]]);
    await runner.run();
    expect(fake.activities).toHaveLength(0);
  });

  it('keeps schedules saved before times existed', async () => {
    const { time: _, ...old } = schedule();
    fake.stored.set('schedules', JSON.stringify([{ ...old, autoFrom: '2026-12-01' }]));
    await runner.run();
    expect(fake.activities).toMatchObject([{ date: '2026-12-01' }]);
  });

  it('leaves unreadable saved data alone', async () => {
    fake.stored.set('schedules', '{broken');
    await expect(runner.save(schedule())).rejects.toThrow();
    expect(fake.stored.get('schedules')).toBe('{broken');
    expect(runner.getSnapshot().error).toBeTruthy();
  });
});
