import { useQuery } from '@tanstack/react-query';
import type { AddonContext } from '@wealthfolio/addon-sdk';
import { Button, useAmountFormatting, useDateFormatting, useNumberFormatting } from '@wealthfolio/ui';
import { useState } from 'react';
import { type Message, render, useT } from '../i18n';
import { type Draft, prepare, withPrice } from '../lib/posting';
import { type Occurrence, isDate, isTime } from '../lib/recurrence';
import type { Schedule } from '../lib/schedule';
import { Field } from './fields';

interface Props {
  ctx: AddonContext;
  schedule: Schedule;
  occurrence: Occurrence;
  accountNames: string;
  note?: Message;
  onPost: (draft: Draft) => Promise<void>;
  onSkip: () => Promise<void>;
}

export function ReviewItem({ ctx, schedule, occurrence, accountNames, note, onPost, onSkip }: Props) {
  const { t } = useT();
  const { formatAmount } = useAmountFormatting();
  const { formatCalendarDate, formatTimeOfDay } = useDateFormatting();
  const { formatQuantity } = useNumberFormatting();
  const [edits, setEdits] = useState<{ date?: string; time?: string; size?: string; price?: string }>({});
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const investing = schedule.kind === 'investment';
  const shares = investing && !schedule.amount;

  const when = { date: edits.date ?? occurrence.date, time: edits.time ?? schedule.time };
  const validWhen = isDate(when.date) && isTime(when.time);
  // Changing the date or time looks up the price again.
  const prepared = useQuery({
    queryKey: ['recurring-transactions', 'draft', schedule, when],
    queryFn: () => prepare(ctx.api, schedule, when),
    enabled: validWhen,
    refetchInterval: ({ state }) => (state.data?.final === false ? 5 * 60_000 : false),
  });
  const base = prepared.data?.draft ?? withPrice(schedule, when, 0);
  const size = edits.size ?? String(shares ? schedule.quantity : schedule.amount);
  const price = edits.price ?? (base.price ? String(base.price) : '');
  const draft = withPrice(
    { ...schedule, [shares ? 'quantity' : 'amount']: Number(size) },
    // A price entered by hand belongs to the chosen time, not to the next trade.
    edits.price === undefined ? base : when,
    investing ? Number(price) : 0,
  );
  const ready = validWhen && Number(size) > 0 && (!investing || (draft.price > 0 && draft.quantity > 0));

  async function act(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="space-y-4 p-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="font-medium">{schedule.name}</p>
          <p className="text-muted-foreground text-sm">
            {validWhen ? formatCalendarDate(draft.date) : t('review.noDateOrTime')}
            {validWhen && draft.time && `, ${formatTimeOfDay(draft.time)}`} · {accountNames}
          </p>
          {investing && (
            <p className="text-muted-foreground text-sm">
              {draft.price > 0
                ? t('review.quantityAt', {
                    quantity: formatQuantity(draft.quantity),
                    symbol: schedule.asset?.symbol ?? '',
                    price: formatAmount(draft.price, schedule.currency),
                  })
                : prepared.isLoading
                  ? t('review.lookingUpPrice')
                  : t('review.noPrice')}
            </p>
          )}
          {prepared.data?.final === false && draft.price > 0 && edits.price === undefined && (
            <p className="text-sm">{t('review.dailyPrice')}</p>
          )}
          {note && <p className="text-sm">{render(note, t)}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draft.amount > 0 && (
            <span className="mr-2 font-medium tabular-nums">{formatAmount(draft.amount, schedule.currency)}</span>
          )}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => setEditing(!editing)}>
            {editing ? t('review.done') : t('common.edit')}
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(onSkip)}>
            {t('review.skip')}
          </Button>
          <Button size="sm" disabled={busy || !ready} onClick={() => void act(() => onPost(draft))}>
            {t('review.post')}
          </Button>
        </div>
      </div>
      {editing && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('common.date')} type="date" value={when.date} onChange={(value) => setEdits({ ...edits, date: value })} />
          <Field label={t('common.time')} type="time" value={when.time} onChange={(value) => setEdits({ ...edits, time: value })} />
          <Field
            label={shares ? t('common.shares') : t('common.amountIn', { currency: schedule.currency })}
            type="number"
            value={size}
            onChange={(value) => setEdits({ ...edits, size: value })}
          />
          {investing && (
            <Field
              label={t('review.priceIn', { currency: schedule.currency })}
              type="number"
              value={price}
              onChange={(value) => setEdits({ ...edits, price: value })}
            />
          )}
        </div>
      )}
    </li>
  );
}
