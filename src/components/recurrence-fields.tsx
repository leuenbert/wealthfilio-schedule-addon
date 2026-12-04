import { Button } from '@wealthfolio/ui';
import { NTH, WEEKDAYS } from '../lib/describe';
import { type ISODate, type Recurrence, dayOf, weekdayOf } from '../lib/recurrence';
import { Choice, Field } from './fields';

const PRESETS = {
  daily: { label: 'Every day', unit: 'day', every: 1 },
  weekdays: { label: 'Every weekday (Mon–Fri)', unit: 'week', every: 1 },
  weekly: { label: 'Weekly', unit: 'week', every: 1 },
  biweekly: { label: 'Every two weeks', unit: 'week', every: 2 },
  monthly: { label: 'Monthly', unit: 'month', every: 1 },
  quarterly: { label: 'Quarterly', unit: 'month', every: 3 },
  halfyearly: { label: 'Every six months', unit: 'month', every: 6 },
  yearly: { label: 'Yearly', unit: 'year', every: 1 },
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
  items: { value: number; label: string; name: string }[];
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
          style={item.label.length > 3 ? { gridColumn: 'span 3' } : undefined}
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
          label="Frequency"
          value={presetOf(rule)}
          options={[
            ...(Object.keys(PRESETS) as Preset[]).map((value) => ({ value, label: PRESETS[value].label })),
            ...(presetOf(rule) === 'custom' ? [{ value: 'custom' as const, label: 'Custom' }] : []),
          ]}
          onChange={applyPreset}
        />
        <div className="grid grid-cols-2 gap-4">
          <Field
            label="Repeat every"
            type="number"
            value={rule.every ? String(rule.every) : ''}
            onChange={(every) => set({ every: Number(every) })}
          />
          <Choice
            label="Unit"
            value={rule.unit}
            options={[
              { value: 'day', label: 'Days' },
              { value: 'week', label: 'Weeks' },
              { value: 'month', label: 'Months' },
              { value: 'year', label: 'Years' },
            ]}
            onChange={(unit) => set({ unit })}
          />
        </div>
      </div>

      {rule.unit === 'week' && (
        <Toggles
          label="Weekdays"
          minWidth="3rem"
          items={[1, 2, 3, 4, 5, 6, 0].map((value) => ({
            value,
            label: WEEKDAYS[value].slice(0, 3),
            name: WEEKDAYS[value],
          }))}
          selected={rule.weekdays}
          onToggle={(day) => set({ weekdays: toggle(rule.weekdays, day) })}
        />
      )}

      {monthly && (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <Choice
              label="On"
              value={rule.nth ? 'nth' : 'days'}
              options={[
                { value: 'days', label: 'Days of the month' },
                { value: 'nth', label: 'A weekday' },
              ]}
              onChange={(mode) => set({ nth: mode === 'nth' ? { week: 1, weekday: weekdayOf(start) } : null })}
            />
            {rule.nth && (
              <div className="grid grid-cols-2 gap-4">
                <Choice
                  label="Which"
                  value={String(rule.nth.week)}
                  options={([1, 2, 3, 4, -1] as const).map((week) => ({
                    value: String(week),
                    label: NTH[week][0].toUpperCase() + NTH[week].slice(1),
                  }))}
                  onChange={(week) =>
                    set({ nth: { week: Number(week) as 1, weekday: rule.nth!.weekday } })
                  }
                />
                <Choice
                  label="Weekday"
                  value={String(rule.nth.weekday)}
                  options={[1, 2, 3, 4, 5, 6, 0].map((day) => ({ value: String(day), label: WEEKDAYS[day] }))}
                  onChange={(weekday) => set({ nth: { week: rule.nth!.week, weekday: Number(weekday) } })}
                />
              </div>
            )}
          </div>
          {!rule.nth && (
            <Toggles
              label="Days of the month"
              minWidth="2.25rem"
              items={Array.from({ length: 31 }, (_, index) => index + 1).map((value) => ({
                value,
                label: value === 31 ? 'Last day' : String(value),
                name: value === 31 ? 'Last day' : `Day ${value}`,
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
            label="If it falls on a weekend"
            value={rule.weekend}
            options={[
              { value: 'keep', label: 'Keep the date' },
              { value: 'before', label: 'Move to Friday' },
              { value: 'after', label: 'Move to Monday' },
            ]}
            onChange={(weekend) => set({ weekend })}
          />
        )}
        <Choice
          label="Ends"
          value={rule.end.kind}
          options={[
            { value: 'never', label: 'Never' },
            { value: 'on', label: 'On a date' },
            { value: 'after', label: 'After a number of times' },
          ]}
          onChange={(kind) =>
            set({
              end: kind === 'on' ? { kind, date: '' } : kind === 'after' ? { kind, count: 12 } : { kind },
            })
          }
        />
        {rule.end.kind === 'on' && (
          <Field
            label="End date"
            type="date"
            value={rule.end.date}
            onChange={(date) => set({ end: { kind: 'on', date } })}
          />
        )}
        {rule.end.kind === 'after' && (
          <Field
            label="Number of times"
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
