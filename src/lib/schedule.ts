import { type ISODate, type LocalTime, type Occurrence, type Recurrence, occurrences } from './recurrence';

export interface ScheduledAsset {
  symbol: string;
  name: string;
  /** Currency prices are quoted in, which can be a minor unit such as GBp. */
  quoteCurrency: string;
  assetId?: string;
  exchangeMic?: string;
  instrumentType?: string;
  providerId?: string;
  providerSymbol?: string;
}

export interface Schedule {
  id: string;
  name: string;
  kind: 'deposit' | 'transfer' | 'investment';
  accountId: string;
  /** Transfers only. */
  toAccountId: string;
  currency: string;
  /** Cash amount. For investments, 0 means buy a fixed `quantity` instead. */
  amount: number;
  quantity: number;
  fee: number;
  asset: ScheduledAsset | null;
  start: ISODate;
  /** `HH:MM` in the user's own time zone. */
  time: string;
  rule: Recurrence;
  /** Review before execution. */
  review: boolean;
  paused: boolean;
  /** Occurrences before this date always wait for review, so a backlog never posts itself. */
  autoFrom: ISODate;
  /** Everything up to this key is handled. `done` lists handled keys after it. */
  handledThrough: ISODate;
  done: ISODate[];
  last: { date: ISODate; status: Outcome } | null;
}

export type Outcome = 'posted' | 'existing' | 'skipped';

/** Due occurrences that have not been posted or skipped, oldest first. */
export function pending(schedule: Schedule, now: LocalTime): Occurrence[] {
  if (schedule.paused) return [];
  const due: Occurrence[] = [];
  for (const occurrence of occurrences(schedule.rule, schedule.start)) {
    if (`${occurrence.date}T${schedule.time}` > now) break;
    if (occurrence.key > schedule.handledThrough && !schedule.done.includes(occurrence.key))
      due.push(occurrence);
  }
  return due;
}

export function upcoming(schedule: Schedule, now: LocalTime, count: number): Occurrence[] {
  const next: Occurrence[] = [];
  for (const occurrence of occurrences(schedule.rule, schedule.start)) {
    if (next.length >= count) break;
    if (`${occurrence.date}T${schedule.time}` > now) next.push(occurrence);
  }
  return next;
}

export function markHandled(
  schedule: Schedule,
  occurrence: Occurrence,
  status: Outcome,
): Schedule {
  const done = new Set(schedule.done).add(occurrence.key);
  let handledThrough = schedule.handledThrough;
  // Fold the leading run of handled keys into one date, so `done` stays short.
  for (const { key } of occurrences(schedule.rule, schedule.start)) {
    if (key <= handledThrough) continue;
    if (!done.has(key)) break;
    handledThrough = key;
  }
  return {
    ...schedule,
    handledThrough,
    done: [...done].filter((key) => key > handledThrough).sort(),
    last: { date: occurrence.date, status },
  };
}
