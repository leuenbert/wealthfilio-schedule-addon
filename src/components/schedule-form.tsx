import type { Account, AddonContext } from '@wealthfolio/addon-sdk';
import {
  Button, Card, CardContent, Checkbox, Label, Page, PageContent, PageHeader, useDateFormatting,
} from '@wealthfolio/ui';
import { useState } from 'react';
import { type Translate, useT } from '../i18n';
import { cashCurrency } from '../lib/currency';
import { addDays, dayOf, isDate, isTime, today, validateRecurrence, weekdayOf } from '../lib/recurrence';
import { type Schedule, pending, upcoming } from '../lib/schedule';
import { AssetSearch } from './asset-search';
import { Choice, Field } from './fields';
import { RecurrenceFields, followStart } from './recurrence-fields';

export function newSchedule(): Schedule {
  const start = today();
  return {
    id: Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''),
    name: '', kind: 'deposit', accountId: '', toAccountId: '', currency: '',
    amount: 0, quantity: 0, fee: 0, asset: null, start, time: '09:00',
    rule: {
      unit: 'month', every: 1, weekdays: [weekdayOf(start)], monthDays: [dayOf(start)],
      nth: null, weekend: 'keep', end: { kind: 'never' },
    },
    review: true, paused: false, autoFrom: start, handledThrough: '', done: [], last: null,
  };
}

/** What is wrong with a schedule, as a translation key, or null. */
function validate(schedule: Schedule, shares: boolean): string | null {
  if (!schedule.name.trim()) return 'errors.name';
  if (!schedule.accountId) return 'errors.account';
  if (schedule.kind === 'transfer' && !schedule.toAccountId) return 'errors.toAccount';
  if (schedule.kind === 'investment' && !schedule.asset) return 'errors.asset';
  if (!((shares ? schedule.quantity : schedule.amount) > 0)) return shares ? 'errors.shares' : 'errors.amount';
  if (!(schedule.fee >= 0)) return 'errors.fee';
  if (!shares && schedule.fee >= schedule.amount) return 'errors.feeTooHigh';
  if (!isDate(schedule.start)) return 'errors.start';
  if (!isTime(schedule.time)) return 'errors.time';
  return validateRecurrence(schedule.rule);
}

function amountLabel(t: Translate, currency: string, investing: boolean) {
  if (investing) return currency ? t('form.amountInWithFee', { currency }) : t('form.amountWithFee');
  return currency ? t('common.amountIn', { currency }) : t('common.amount');
}

const FORM_ID = 'schedule-form';

interface Props {
  heading: string;
  ctx: AddonContext;
  accounts: Account[];
  initial: Schedule;
  onSave: (schedule: Schedule) => Promise<void>;
  onCancel: () => void;
}

export function ScheduleForm({ heading, ctx, accounts, initial, onSave, onCancel }: Props) {
  const { t } = useT();
  const { formatCalendarDate } = useDateFormatting();
  const [form, setForm] = useState(initial);
  const [amount, setAmount] = useState(initial.amount ? String(initial.amount) : '');
  const [quantity, setQuantity] = useState(initial.quantity ? String(initial.quantity) : '');
  const [fee, setFee] = useState(initial.fee ? String(initial.fee) : '');
  const [mode, setMode] = useState<'amount' | 'shares'>(initial.quantity ? 'shares' : 'amount');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (change: Partial<Schedule>) => setForm((current) => ({ ...current, ...change }));

  const investing = form.kind === 'investment';
  const shares = investing && mode === 'shares';
  const account = accounts.find(({ id }) => id === form.accountId);
  const currency =
    investing && form.asset ? cashCurrency(form.asset.quoteCurrency) : (account?.currency ?? '');
  const schedule: Schedule = {
    ...form,
    currency,
    name: form.name.trim(),
    amount: shares ? 0 : Number(amount),
    quantity: shares ? Number(quantity) : 0,
    fee: investing ? Number(fee) : 0,
    asset: investing ? form.asset : null,
    toAccountId: form.kind === 'transfer' ? form.toAccountId : '',
  };
  const valid = isDate(form.start) && !validateRecurrence(form.rule);
  const yesterday = `${addDays(today(), -1)}T24:00`;
  const next = valid ? upcoming(schedule, yesterday, 3) : [];
  const past = valid ? pending(schedule, yesterday).length : 0;
  const targets = accounts.filter(({ id, currency }) => id !== form.accountId && currency === account?.currency);
  const options = (list: Account[]) => list.map(({ id, name, currency }) => ({ value: id, label: `${name} (${currency})` }));

  async function submit() {
    const problem = validate(schedule, shares);
    setError(problem && t(problem));
    if (problem) return;
    setSaving(true);
    try {
      await onSave(schedule);
    } catch (cause) {
      setError(t('form.saveFailed', { error: cause instanceof Error ? cause.message : String(cause) }));
      setSaving(false);
    }
  }

  return (
    <Page>
      <PageHeader
        heading={heading}
        onBack={onCancel}
        actions={<Button type="submit" form={FORM_ID} disabled={saving}>{t('form.save')}</Button>}
      />
      <PageContent style={{ minHeight: 0 }}>
        <form
          id={FORM_ID}
          noValidate
          className="space-y-4"
          onChange={() => setError(null)}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          {error && <p role="alert" className="text-destructive text-sm">{error}</p>}
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <div className="min-w-0 space-y-4">
              <Card>
                <CardContent className="space-y-4 p-6">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Choice
                      label={t('form.type')}
                      value={form.kind}
                      options={[
                        { value: 'deposit', label: t('form.kind.deposit') },
                        { value: 'transfer', label: t('form.kind.transfer') },
                        { value: 'investment', label: t('form.kind.investment') },
                      ]}
                      onChange={(kind) => set({ kind })}
                    />
                    <Field
                      label={t('form.name')}
                      value={form.name}
                      placeholder={t('form.namePlaceholder')}
                      onChange={(name) => set({ name })}
                    />
                    <Choice
                      label={form.kind === 'transfer' ? t('form.fromAccount') : t('form.account')}
                      value={form.accountId}
                      placeholder={t('form.chooseAccount')}
                      options={options(accounts)}
                      onChange={(accountId) => set({ accountId, toAccountId: '' })}
                    />
                    {form.kind === 'transfer' && (
                      <Choice
                        label={t('form.toAccount')}
                        value={form.toAccountId}
                        placeholder={
                          account && !targets.length
                            ? t('form.noOtherAccount', { currency: account.currency })
                            : t('form.chooseAccount')
                        }
                        options={options(targets)}
                        onChange={(toAccountId) => set({ toAccountId })}
                      />
                    )}
                    {investing && (
                      <div className="min-w-0 sm:col-span-2">
                        <AssetSearch
                          ctx={ctx}
                          asset={form.asset}
                          fallbackCurrency={account?.currency ?? ''}
                          onChange={(asset) => set({ asset })}
                        />
                      </div>
                    )}
                    {investing && (
                      <Choice
                        label={t('form.buy')}
                        value={mode}
                        options={[
                          { value: 'amount', label: t('form.buyAmount') },
                          { value: 'shares', label: t('form.buyShares') },
                        ]}
                        onChange={setMode}
                      />
                    )}
                    {shares ? (
                      <Field label={t('common.shares')} type="number" value={quantity} onChange={setQuantity} />
                    ) : (
                      <Field
                        label={amountLabel(t, currency, investing)}
                        type="number"
                        value={amount}
                        onChange={setAmount}
                      />
                    )}
                    {investing && <Field label={t('form.fee')} type="number" value={fee} placeholder="0" onChange={setFee} />}
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-2 p-6">
                  <div className="flex items-center gap-3">
                    <Checkbox
                      id="review"
                      checked={form.review}
                      onCheckedChange={(review) => set({ review: review === true })}
                    />
                    <Label htmlFor="review">{t('form.review')}</Label>
                  </div>
                  <p className="text-muted-foreground text-sm">
                    {form.review ? t('form.reviewOn') : t('form.reviewOff')}
                  </p>
                  {past > 0 && !form.paused && (
                    <p className="text-sm">
                      {t('form.pastDates', { count: past })}
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
            <Card>
              <CardContent className="space-y-4 p-6">
                <div className="grid grid-cols-2 gap-4">
                  <Field
                    label={t('form.startDate')}
                    type="date"
                    value={form.start}
                    onChange={(start) =>
                      set({ start, rule: isDate(start) && isDate(form.start) ? followStart(form.rule, form.start, start) : form.rule })
                    }
                  />
                  <Field label={t('common.time')} type="time" value={form.time} onChange={(time) => set({ time })} />
                </div>
                <RecurrenceFields rule={form.rule} start={isDate(form.start) ? form.start : today()} onChange={(rule) => set({ rule })} />
                {investing && (
                  <p className="text-muted-foreground text-sm">
                    {t('form.marketPrice')}
                  </p>
                )}
                {next.length > 0 && (
                  <p className="text-muted-foreground text-sm">
                    {t('form.nextDates', { dates: next.map(({ date }) => formatCalendarDate(date)).join(' · ') })}
                  </p>
                )}
              </CardContent>
            </Card>
          </div>
        </form>
      </PageContent>
    </Page>
  );
}
