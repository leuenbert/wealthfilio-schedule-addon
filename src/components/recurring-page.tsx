import { useQuery } from '@tanstack/react-query';
import type { AddonContext } from '@wealthfolio/addon-sdk';
import {
  Badge, Button, Card, CardContent, Page, PageContent, PageHeader, useAmountFormatting, useDateFormatting,
} from '@wealthfolio/ui';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { useT } from '../i18n';
import { describeRecurrence } from '../lib/describe';
import type { Draft } from '../lib/posting';
import { type Occurrence, localTime } from '../lib/recurrence';
import { type Runner, noteKey } from '../lib/runner';
import { type Schedule, pending, upcoming } from '../lib/schedule';
import { Confirm } from './fields';
import { ReviewItem } from './review-item';
import { ScheduleForm, newSchedule } from './schedule-form';

const REVIEW_LIMIT = 20;

interface Props {
  ctx: AddonContext;
  runner: Runner;
  runNow: () => Promise<void>;
}

export function RecurringPage({ ctx, runner, runNow }: Props) {
  const { loaded, error, schedules, notes } = useSyncExternalStore(runner.subscribe, runner.getSnapshot);
  const { t, language } = useT();
  const { formatAmount } = useAmountFormatting();
  const { formatCalendarDate, formatTimeOfDay } = useDateFormatting();
  const [editing, setEditing] = useState<Schedule | null>(null);
  const accounts = useQuery({
    queryKey: ['recurring-transactions', 'accounts'],
    queryFn: () => ctx.api.accounts.getAll(),
  });
  useEffect(() => void runNow(), [runNow]);

  const now = localTime();
  const usable = (accounts.data ?? []).filter(
    (account) => account.isActive && !account.isArchived && account.trackingMode !== 'HOLDINGS',
  );
  const accountName = (id: string) => accounts.data?.find((account) => account.id === id)?.name ?? t('page.unknownAccount');
  const accountNames = (schedule: Schedule) =>
    schedule.kind === 'transfer'
      ? `${accountName(schedule.accountId)} → ${accountName(schedule.toAccountId)}`
      : accountName(schedule.accountId);
  const size = (schedule: Schedule) => {
    const size = schedule.amount
      ? formatAmount(schedule.amount, schedule.currency)
      : t('page.shareCount', { count: schedule.quantity });
    return schedule.asset ? t('page.sizeOf', { size, symbol: schedule.asset.symbol }) : size;
  };
  const due = schedules
    .flatMap((schedule) => pending(schedule, now).map((occurrence) => ({ schedule, occurrence })))
    .sort((a, b) => `${a.occurrence.date}T${a.schedule.time}`.localeCompare(`${b.occurrence.date}T${b.schedule.time}`));

  async function attempt(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (cause) {
      ctx.api.toast.error(cause instanceof Error ? cause.message : String(cause));
    }
  }
  const post = (schedule: Schedule, occurrence: Occurrence, draft: Draft) =>
    attempt(async () => {
      const outcome = await runner.post(schedule.id, occurrence, draft);
      if (outcome === 'posted') ctx.api.toast.success(t('page.postedName', { name: schedule.name }));
      if (outcome === 'existing') ctx.api.toast.info(t('page.existingName', { name: schedule.name }));
    });
  const skipAll = () =>
    attempt(async () => {
      for (const { schedule, occurrence } of due) await runner.skip(schedule.id, occurrence);
    });

  async function save(schedule: Schedule) {
    await runner.save(schedule);
    setEditing(null);
    await runNow();
  }

  if (editing)
    return (
      <ScheduleForm
        key={editing.id}
        heading={schedules.some(({ id }) => id === editing.id) ? t('page.editSchedule') : t('page.newSchedule')}
        ctx={ctx}
        accounts={usable}
        initial={editing}
        onSave={save}
        onCancel={() => setEditing(null)}
      />
    );

  return (
    <Page>
      <PageHeader
        heading={t('page.title')}
        actions={
          <Button disabled={!accounts.data || !!error} onClick={() => setEditing(newSchedule())}>
            {t('page.newSchedule')}
          </Button>
        }
      />
      <PageContent style={{ minHeight: 0 }}>
        <div className="space-y-6">
          {error && <p role="alert" className="text-destructive">{t('page.loadSchedulesFailed', { error })}</p>}
          {accounts.isError && <p role="alert" className="text-destructive">{t('page.loadAccountsFailed')}</p>}

          {due.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-4">
                <h2 className="text-lg font-semibold">{t('page.toReview', { count: due.length })}</h2>
                {due.length > 1 && (
                  <Confirm
                    trigger={<Button variant="ghost" size="sm">{t('page.skipAll')}</Button>}
                    title={t('page.skipAllTitle', { count: due.length })}
                    description={t('page.skipAllDescription')}
                    action={t('page.skipAll')}
                    onConfirm={() => void skipAll()}
                  />
                )}
              </div>
              <Card>
                <CardContent className="p-0">
                  <ul className="divide-y">
                    {due.slice(0, REVIEW_LIMIT).map(({ schedule, occurrence }) => {
                      const key = noteKey(schedule.id, occurrence.key);
                      return (
                        <ReviewItem
                          key={key}
                          ctx={ctx}
                          schedule={schedule}
                          occurrence={occurrence}
                          accountNames={accountNames(schedule)}
                          note={notes[key]}
                          onPost={(draft) => post(schedule, occurrence, draft)}
                          onSkip={() => attempt(() => runner.skip(schedule.id, occurrence))}
                        />
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
              {due.length > REVIEW_LIMIT && (
                <p className="text-muted-foreground text-sm">{t('page.showingOldest', { count: REVIEW_LIMIT })}</p>
              )}
            </section>
          )}

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">{t('page.schedules')}</h2>
            {loaded && !error && !schedules.length && (
              <p className="text-muted-foreground">
                {t('page.empty')}
              </p>
            )}
            {schedules.length > 0 && (
              <Card>
                <CardContent className="p-0">
                  <ul className="divide-y">
                    {schedules.map((schedule) => {
                      const [next] = upcoming(schedule, now, 1);
                      return (
                        <li key={schedule.id} className="grid items-center gap-4 p-4 lg:grid-cols-3">
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-medium">{schedule.name}</span>
                              <Badge variant="secondary">
                                {t(schedule.paused ? 'page.paused' : schedule.review ? 'page.reviewFirst' : 'page.automatic')}
                              </Badge>
                            </div>
                            <p className="text-muted-foreground text-sm">
                              {size(schedule)} · {accountNames(schedule)}
                            </p>
                          </div>
                          <div className="min-w-0 space-y-1">
                            <p className="text-sm">
                              {t('page.ruleAt', {
                                rule: describeRecurrence(schedule.rule, schedule.start, t, language),
                                time: formatTimeOfDay(schedule.time),
                              })}
                            </p>
                            <p className="text-muted-foreground text-sm">
                              {next ? t('page.next', { date: formatCalendarDate(next.date) }) : t('page.noMoreDates')}
                              {schedule.last &&
                                ` · ${t('page.last', {
                                  date: formatCalendarDate(schedule.last.date),
                                  outcome: t(`page.outcome.${schedule.last.status}`),
                                })}`}
                            </p>
                          </div>
                          <div className="flex gap-2 lg:justify-end">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => void attempt(() => runner.save({ ...schedule, paused: !schedule.paused }))}
                            >
                              {schedule.paused ? t('page.resume') : t('page.pause')}
                            </Button>
                            <Button size="sm" variant="outline" disabled={!accounts.data} onClick={() => setEditing(schedule)}>
                              {t('common.edit')}
                            </Button>
                            <Confirm
                              trigger={<Button size="sm" variant="outline">{t('page.delete')}</Button>}
                              title={t('page.deleteTitle', { name: schedule.name })}
                              description={t('page.deleteDescription')}
                              action={t('page.deleteAction')}
                              onConfirm={() => void attempt(() => runner.remove(schedule.id))}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            )}
          </section>
        </div>
      </PageContent>
    </Page>
  );
}
