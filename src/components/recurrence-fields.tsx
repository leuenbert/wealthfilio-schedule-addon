import { Button } from '@wealthfolio/ui';
import { capitalize, useT } from '../i18n';
import { nthKey, weekdayName } from '../lib/describe';
import { type ISODate, type Recurrence, dayOf, weekdayOf } from '../lib/recurrence';
import { Choice, Field } from './fields';

const PRESETS = {
  daily: { unit: 'day', every: 1 },
  weekdays: { unit: 'week', every: 1 },
  weekly: { unit: 'week', every: 1 },
  biweekly: { unit: 'week', every: 2 },
  monthly: { unit: 'month', every: 1 },
  quarterly: { unit: 'month', every: 3 },
  halfyearly: { unit: 'month', every: 6 },
  yearly: { unit: 'year', every: 1 },
} as const;
type Preset = keyof typeof PRESETS;

const WORKWEEK = [1, 2, 3, 4, 5];
const isWorkweek = (days: number[]) => days.length === 5 && WORKWEEK.every((day) => days.includes(day));

function presetOf(rule: Recurrence): Preset | 'custom' {
  if (rule.unit === 'week' && rule.every === 1) return isWorkweek(rule.weekdays) ? 'weekdays' : 'weekly';
  const match = (Object.keys(PRESETS) as Preset[]).find(
    (key) => PRESETS[key].unit === rule.unit && PRESETS[key].every === rule.every,
  );
  return match ?? 'custom';
}

const toggle = (list: number[], item: number) =>
  list.includes(item) ? list.filter((other) => other !== item) : [...list, item];

function Toggles(props: {
  label: string;
  minWidth: string;
  items: { value: number; label: string; name: string; wide?: boolean }[];
  selected: number[];
  onToggle: (value: number) => void;
}) {
  return (
    <div
      role="group"
      aria-label={props.label}
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${props.minWidth}, 1fr))` }}
    >
      {props.items.map((item) => (
        <Button
          key={item.value}
          type="button"
          size="sm"
          className="px-0"
          // "Last day" needs the room of three dates.
          style={item.wide ? { gridColumn: 'span 3' } : undefined}
          variant={props.selected.includes(item.value) ? 'default' : 'outline'}
          aria-pressed={props.selected.includes(item.value)}
          aria-label={item.name}
          onClick={() => props.onToggle(item.value)}
        >
          {item.label}
        </Button>
      ))}
    </div>
  );
}

interface Props {
  rule: Recurrence;
  start: ISODate;
  onChange: (rule: Recurrence) => void;
}

export function RecurrenceFields({ rule, start, onChange }: Props) {
  const { t, language } = useT();
  const set = (change: Partial<Recurrence>) => onChange({ ...rule, ...change });
  const monthly = rule.unit === 'month' || rule.unit === 'year';

  function applyPreset(preset: Preset | 'custom') {
    if (preset === 'custom') return;
    const { unit, every } = PRESETS[preset];
    let { weekdays } = rule;
    if (preset === 'weekdays') weekdays = WORKWEEK;
    else if (isWorkweek(weekdays)) weekdays = [weekdayOf(start)];
    set({ unit, every, weekdays });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice
          label={t('recurrence.frequency')}
          value={presetOf(rule)}
          options={[
            ...(Object.keys(PRESETS) as Preset[]).map((value) => ({ value, label: t(`recurrence.preset.${value}`) })),
            ...(presetOf(rule) === 'custom' ? [{ value: 'custom' as const, label: t('recurrence.preset.custom') }] : []),
          ]}
          onChange={applyPreset}
        />
        <div className="grid grid-cols-2 gap-4">
          <Field
            label={t('recurrence.repeatEvery')}
            type="number"
            value={rule.every ? String(rule.every) : ''}
            onChange={(every) => set({ every: Number(every) })}
          />
          <Choice
            label={t('recurrence.unit')}
            value={rule.unit}
            options={[
              { value: 'day', label: t('recurrence.units.day') },
              { value: 'week', label: t('recurrence.units.week') },
              { value: 'month', label: t('recurrence.units.month') },
              { value: 'year', label: t('recurrence.units.year') },
            ]}
            onChange={(unit) => set({ unit })}
          />
        </div>
      </div>

      {rule.unit === 'week' && (
        <Toggles
          label={t('recurrence.weekdays')}
          minWidth="3rem"
          items={[1, 2, 3, 4, 5, 6, 0].map((value) => ({
            value,
            label: capitalize(weekdayName(value, 'short', language), language),
            name: capitalize(weekdayName(value, 'long', language), language),
          }))}
          selected={rule.weekdays}
          onToggle={(day) => set({ weekdays: toggle(rule.weekdays, day) })}
        />
      )}

      {monthly && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Choice
              label={t('recurrence.on')}
              value={rule.nth ? 'nth' : 'days'}
              options={[
                { value: 'days', label: t('recurrence.daysOfMonth') },
                { value: 'nth', label: t('recurrence.aWeekday') },
              ]}
              onChange={(mode) => set({ nth: mode === 'nth' ? { week: 1, weekday: weekdayOf(start) } : null })}
            />
            {rule.nth && (
              <div className="grid grid-cols-2 gap-4">
                <Choice
                  label={t('recurrence.which')}
                  value={String(rule.nth.week)}
                  options={([1, 2, 3, 4, -1] as const).map((week) => ({
                    value: String(week),
                    label: t(`recurrence.nth.${nthKey(week)}`),
                  }))}
                  onChange={(week) =>
                    set({ nth: { week: Number(week) as 1, weekday: rule.nth!.weekday } })
                  }
                />
                <Choice
                  label={t('recurrence.weekday')}
                  value={String(rule.nth.weekday)}
                  options={[1, 2, 3, 4, 5, 6, 0].map((day) => ({
                    value: String(day),
                    label: capitalize(weekdayName(day, 'long', language), language),
                  }))}
                  onChange={(weekday) => set({ nth: { week: rule.nth!.week, weekday: Number(weekday) } })}
                />
              </div>
            )}
          </div>
          {!rule.nth && (
            <Toggles
              label={t('recurrence.daysOfMonth')}
              minWidth="2.25rem"
              items={Array.from({ length: 31 }, (_, index) => index + 1).map((value) => ({
                value,
                label: value === 31 ? t('recurrence.lastDay') : String(value),
                name: value === 31 ? t('recurrence.lastDay') : t('recurrence.day', { day: value }),
                wide: value === 31,
              }))}
              selected={rule.monthDays}
              onToggle={(day) => set({ monthDays: toggle(rule.monthDays, day) })}
            />
          )}
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {monthly && (
          <Choice
            label={t('recurrence.weekend')}
            value={rule.weekend}
            options={[
              { value: 'keep', label: t('recurrence.keep') },
              { value: 'before', label: t('recurrence.before') },
              { value: 'after', label: t('recurrence.after') },
            ]}
            onChange={(weekend) => set({ weekend })}
          />
        )}
        <Choice
          label={t('recurrence.ends')}
          value={rule.end.kind}
          options={[
            { value: 'never', label: t('recurrence.never') },
            { value: 'on', label: t('recurrence.onDate') },
            { value: 'after', label: t('recurrence.afterCount') },
          ]}
          onChange={(kind) =>
            set({
              end: kind === 'on' ? { kind, date: '' } : kind === 'after' ? { kind, count: 12 } : { kind },
            })
          }
        />
        {rule.end.kind === 'on' && (
          <Field
            label={t('recurrence.endDate')}
            type="date"
            value={rule.end.date}
            onChange={(date) => set({ end: { kind: 'on', date } })}
          />
        )}
        {rule.end.kind === 'after' && (
          <Field
            label={t('recurrence.count')}
            type="number"
            value={rule.end.count ? String(rule.end.count) : ''}
            onChange={(count) => set({ end: { kind: 'after', count: Number(count) } })}
          />
        )}
      </div>
    </div>
  );
}

/** Keeps the chosen day in step with the start date until the user picks their own. */
export function followStart(rule: Recurrence, from: ISODate, to: ISODate): Recurrence {
  const only = (list: number[], value: number) => list.length === 1 && list[0] === value;
  return {
    ...rule,
    weekdays: only(rule.weekdays, weekdayOf(from)) ? [weekdayOf(to)] : rule.weekdays,
    monthDays: only(rule.monthDays, dayOf(from)) ? [dayOf(to)] : rule.monthDays,
  };
}
