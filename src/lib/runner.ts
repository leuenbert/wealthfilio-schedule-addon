import type { HostAPI } from '@wealthfolio/addon-sdk';
import type { Message } from '../i18n/translate';
import { type Draft, type PostingAPI, post, prepare } from './posting';
import { type ISODate, type LocalTime, type Occurrence, addDays, localTime } from './recurrence';
import { type Outcome, type Schedule, markHandled, pending } from './schedule';

const STORAGE_KEY = 'schedules';
/** How long an automatic investment waits for a price before asking for one. */
const PRICE_WAIT_DAYS = 7;
const MINUTE = 60_000;

export interface Snapshot {
  loaded: boolean;
  error: string | null;
  schedules: Schedule[];
  /** Why an automatic occurrence was not posted, by `noteKey`. */
  notes: Record<string, Message>;
}

export const noteKey = (scheduleId: string, key: ISODate) => `${scheduleId}:${key}`;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const sameNote = (a?: Message, b?: Message) => JSON.stringify(a) === JSON.stringify(b);

type RunnerAPI = PostingAPI & Pick<HostAPI, 'storage'>;

/** Owns the saved schedules and posts whatever is due. */
export class Runner {
  private snapshot: Snapshot = { loaded: false, error: null, schedules: [], notes: {} };
  private listeners = new Set<() => void>();
  private queue: Promise<unknown> = Promise.resolve();
  private stopped = false;
  /** When to look for a missing price again, by `noteKey`. */
  private retryAt = new Map<string, number>();

  constructor(
    private api: RunnerAPI,
    private now: () => LocalTime = localTime,
  ) {}

  getSnapshot = () => this.snapshot;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  stop() {
    this.stopped = true;
  }

  save(schedule: Schedule) {
    return this.exclusive(async () => {
      const schedules = await this.read();
      const existing = schedules.find(({ id }) => id === schedule.id);
      // Keep progress made since the form was opened.
      const saved = existing
        ? {
            ...schedule,
            handledThrough: existing.handledThrough,
            done: existing.done,
            last: existing.last,
          }
        : { ...schedule };
      saved.autoFrom = this.now().slice(0, 10);
      this.retryAt.clear();
      await this.write(
        existing
          ? schedules.map((item) => (item.id === saved.id ? saved : item))
          : [...schedules, saved],
      );
    });
  }

  remove(id: string) {
    return this.exclusive(async () => {
      await this.write((await this.read()).filter((schedule) => schedule.id !== id));
    });
  }

  post(id: string, occurrence: Occurrence, draft: Draft): Promise<Outcome | null> {
    return this.exclusive(() =>
      this.handle(id, occurrence, (s) => post(this.api, s, occurrence.key, draft)),
    );
  }

  skip(id: string, occurrence: Occurrence): Promise<Outcome | null> {
    return this.exclusive(() => this.handle(id, occurrence, async () => 'skipped'));
  }

  /** Posts every due automatic occurrence and returns how many were recorded. */
  run(): Promise<{ posted: number; failed: number }> {
    return this.exclusive(async () => {
      const notes: Record<string, Message> = {};
      const result = { posted: 0, failed: 0 };
      for (const schedule of await this.read()) {
        if (schedule.review) continue;
        for (const occurrence of pending(schedule, this.now())) {
          if (this.stopped) return result;
          if (occurrence.date < schedule.autoFrom) continue;
          const note = noteKey(schedule.id, occurrence.key);
          try {
            const when = { date: occurrence.date, time: schedule.time };
            if (schedule.kind === 'investment') {
              const now = new Date(this.now()).getTime();
              if (now < (this.retryAt.get(note) ?? 0)) {
                notes[note] = this.snapshot.notes[note];
                continue;
              }
              // Markets can stay closed for days, so look less often after the first hour.
              const recent = now - new Date(`${when.date}T${when.time}`).getTime() < 60 * MINUTE;
              this.retryAt.set(note, now + (recent ? 5 : 30) * MINUTE);
            }
            const { draft, final } = await prepare(this.api, schedule, when, this.now());
            if (!final) {
              const expired = addDays(occurrence.date, PRICE_WAIT_DAYS) < this.now().slice(0, 10);
              notes[note] = expired
                ? { key: 'notes.noPrice' }
                : { key: 'notes.waitingForPrice' };
              continue;
            }
            const outcome = await this.handle(schedule.id, occurrence, (s) =>
              post(this.api, s, occurrence.key, draft),
            );
            if (outcome === 'posted') result.posted++;
          } catch (error) {
            notes[note] = { text: message(error) };
            // Only a new failure is worth interrupting the user for.
            if (!sameNote(this.snapshot.notes[note], notes[note])) result.failed++;
          }
        }
      }
      this.publish({ notes });
      return result;
    });
  }

  private async handle(
    id: string,
    occurrence: Occurrence,
    action: (schedule: Schedule) => Promise<Outcome>,
  ): Promise<Outcome | null> {
    const schedule = (await this.read()).find((item) => item.id === id);
    const due = schedule && pending(schedule, this.now()).some(({ key }) => key === occurrence.key);
    if (!due) return null;
    const outcome = await action(schedule);
    const handled = markHandled(schedule, occurrence, outcome);
    await this.write(this.snapshot.schedules.map((item) => (item.id === id ? handled : item)));
    return outcome;
  }

  /** One change at a time, so a click can't race the automatic run. */
  private exclusive<T>(task: () => Promise<T>): Promise<T> {
    const result = this.queue.then(task);
    this.queue = result.catch(() => undefined);
    return result;
  }

  /** Always reads storage again, because it syncs between devices. */
  private async read(): Promise<Schedule[]> {
    try {
      const raw = await this.api.storage.get(STORAGE_KEY);
      const saved: Schedule[] = raw ? JSON.parse(raw) : [];
      // Version 1.0 had no time of day.
      const schedules = saved.map((schedule) => ({ ...schedule, time: schedule.time ?? '00:00' }));
      this.publish({ loaded: true, error: null, schedules });
      return schedules;
    } catch (error) {
      this.publish({ loaded: true, error: message(error) });
      throw error;
    }
  }

  private async write(schedules: Schedule[]) {
    await this.api.storage.set(STORAGE_KEY, JSON.stringify(schedules));
    this.publish({ schedules });
  }

  private publish(change: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    this.listeners.forEach((listener) => listener());
  }
}
