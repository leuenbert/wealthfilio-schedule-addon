import type { ActivityImport, HostAPI, Quote } from '@wealthfolio/addon-sdk';
import { cashCurrency, majorPrice, round } from './currency';
import { marketPrice } from './market-price';
import { type ISODate, type LocalTime, localTime } from './recurrence';
import type { Schedule, ScheduledAsset } from './schedule';

export type PostingAPI = Pick<HostAPI, 'activities' | 'market' | 'network' | 'quotes'>;

/** The values one occurrence is recorded with. Editable during review. */
export interface Draft {
  date: ISODate;
  /** Empty when only the day is known, as with a daily price. */
  time: string;
  amount: number;
  /** Investments only. */
  quantity: number;
  price: number;
}

export function priceFrom(quotes: Quote[], date: ISODate, currency: string) {
  const usable = quotes
    .filter((quote) => quote.close > 0 && cashCurrency(quote.currency) === currency)
    .map((quote) => ({
      date: quote.timestamp.slice(0, 10),
      price: majorPrice(quote.close, quote.currency),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  // An order placed on a closed day executes at the next quote.
  const execution = usable.find((quote) => quote.date >= date);
  const latest = usable[usable.length - 1];
  return { execution, latest };
}

async function findAssetId(api: PostingAPI, asset: ScheduledAsset): Promise<string | undefined> {
  if (asset.assetId) return asset.assetId;
  // The asset only exists in Wealthfolio once something has been recorded for it.
  const results = await api.market.searchTicker(asset.symbol);
  return results.find(
    (result) =>
      result.existingAssetId &&
      (result.canonicalSymbol ?? result.symbol) === asset.symbol &&
      (result.canonicalExchangeMic ?? result.exchangeMic) === asset.exchangeMic,
  )?.existingAssetId;
}

type When = Pick<Draft, 'date' | 'time'>;

/** Fills in quantity or amount, whichever the schedule leaves open. */
export function withPrice(schedule: Schedule, { date, time }: When, price: number): Draft {
  const { amount, quantity, fee } = schedule;
  if (!price) return { date, time, price: 0, amount, quantity };
  if (amount > 0)
    return { date, time, price, amount, quantity: round(Math.max(amount - fee, 0) / price, 8) };
  return { date, time, price, amount: round(quantity * price + fee, 2), quantity };
}

/** `final` is false while an investment has no price for its time yet. */
export async function prepare(
  api: PostingAPI,
  schedule: Schedule,
  when: When,
  now: LocalTime = localTime(),
): Promise<{ draft: Draft; final: boolean }> {
  const { asset, currency } = schedule;
  if (schedule.kind !== 'investment' || !asset)
    return { draft: withPrice(schedule, when, 0), final: true };

  const at = new Date(`${when.date}T${when.time || '00:00'}`);
  const market = await marketPrice(api.network, asset, currency, at, new Date(now));
  if (market.status === 'found') {
    const [date, time] = localTime(market.at).split('T');
    return { draft: withPrice(schedule, { date, time }, market.price), final: true };
  }

  const assetId = await findAssetId(api, asset);
  const quotes = assetId ? await api.quotes.getHistory(assetId) : [];
  const { execution, latest } = priceFrom(quotes, when.date, currency);
  // Without intraday prices, the day's price is the closest there is.
  if (execution && market.status === 'unavailable')
    return {
      draft: withPrice(schedule, { date: execution.date, time: '' }, execution.price),
      final: true,
    };
  return { draft: withPrice(schedule, when, latest?.price ?? 0), final: false };
}

export function buildRows(schedule: Schedule, key: ISODate, draft: Draft): ActivityImport[] {
  const row = {
    // Midnight means no particular time, so only the day is recorded.
    date:
      draft.time && draft.time !== '00:00'
        ? new Date(`${draft.date}T${draft.time}`).toISOString()
        : draft.date,
    currency: schedule.currency,
    amount: draft.amount,
    symbol: '',
    comment: schedule.name,
    // Wealthfolio refuses a second activity with the same ID in an account.
    sourceRecordId: `${schedule.id}:${key}`,
    isValid: true,
    isDraft: false,
  };
  const { accountId, asset } = schedule;
  if (schedule.kind === 'deposit') return [{ ...row, accountId, activityType: 'DEPOSIT' }];
  if (schedule.kind === 'transfer')
    return [
      { ...row, accountId, activityType: 'TRANSFER_OUT', isExternal: false },
      { ...row, accountId: schedule.toAccountId, activityType: 'TRANSFER_IN', isExternal: false },
    ];
  if (!asset) throw new Error('Choose what to invest in.');
  return [
    {
      ...row,
      accountId,
      activityType: 'BUY',
      quantity: draft.quantity,
      unitPrice: draft.price,
      fee: schedule.fee,
      symbol: asset.symbol,
      symbolName: asset.name,
      assetId: asset.assetId,
      exchangeMic: asset.exchangeMic,
      quoteCcy: asset.quoteCurrency,
      instrumentType: asset.instrumentType,
      providerId: asset.providerId,
      providerSymbol: asset.providerSymbol,
    },
  ];
}

const errorsIn = (rows: ActivityImport[]) =>
  rows.flatMap((row) => Object.values(row.errors ?? {}).flat());

/** Records one occurrence. Safe to repeat: a second call returns `existing`. */
export async function post(
  api: PostingAPI,
  schedule: Schedule,
  key: ISODate,
  draft: Draft,
): Promise<'posted' | 'existing'> {
  if (!(draft.amount > 0)) throw new Error('Enter an amount above 0.');
  if (schedule.kind === 'investment' && !(draft.price > 0 && draft.quantity > 0))
    throw new Error('Enter a price and quantity above 0.');

  const checked = await api.activities.checkImport(buildRows(schedule, key, draft));
  const errors = errorsIn(checked);
  if (errors.length || checked.some((row) => !row.isValid))
    throw new Error(errors.join(' ') || 'Wealthfolio rejected this transaction.');

  const duplicates = checked.filter((row) => row.duplicateOfId).length;
  if (duplicates === checked.length) return 'existing';
  // Importing the other side alone would leave an unlinked half of a transfer.
  if (duplicates)
    throw new Error('One side of this transfer is already recorded. Add the other side by hand.');

  const { summary, activities } = await api.activities.import(checked);
  if (summary.imported === checked.length) return 'posted';
  if (summary.duplicates === checked.length) return 'existing';
  throw new Error(errorsIn(activities).join(' ') || 'Wealthfolio did not record this transaction.');
}
