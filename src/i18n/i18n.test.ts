import type { AddonTranslationBundle } from '@wealthfolio/addon-sdk';
import { describe, expect, it } from 'vitest';
import { describeRecurrence } from '../lib/describe';
import type { Recurrence } from '../lib/recurrence';
import { resources } from './resources';
import { type Language, resolveLanguage, translateIn } from './translate';

const PLURAL = /_(zero|one|two|few|many|other)$/;

/** Every key, with plural forms folded into their base and contexts dropped. */
function keys(bundle: AddonTranslationBundle, prefix = ''): Set<string> {
  const found = new Set<string>();
  for (const [key, value] of Object.entries(bundle)) {
    const path = prefix + key;
    if (typeof value === 'string') {
      if (!/_\d+$/.test(path)) found.add(path.replace(PLURAL, ''));
    } else keys(value, `${path}.`).forEach((nested) => found.add(nested));
  }
  return found;
}

const placeholders = (text: string) => [...text.matchAll(/\{\{(\w+)\}\}/g)].map(([, name]) => name).sort();

function strings(bundle: AddonTranslationBundle, prefix = ''): [string, string][] {
  return Object.entries(bundle).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value] as [string, string]] : strings(value, `${prefix + key}.`),
  );
}

const english = keys(resources.en);
const languages = Object.keys(resources) as Language[];

describe('translations', () => {
  it.each(languages)('%s has every English string and no others', (language) => {
    expect([...keys(resources[language])].sort()).toEqual([...english].sort());
  });

  it.each(languages)('%s has every plural form its language uses', (language) => {
    const plurals = new Intl.PluralRules(language === 'pt' ? 'pt-BR' : language).resolvedOptions().pluralCategories;
    const all = new Map(strings(resources[language]));
    for (const [key] of strings(resources.en).filter(([key]) => key.endsWith('_other'))) {
      const base = key.replace(PLURAL, '');
      // "Every N days" only counts from 2; 1 has its own key.
      const unused = base.startsWith('describe.every.') ? ['zero', 'one'] : [];
      // Outside Arabic, `many` only applies to numbers in the millions, which `_other` reads fine for.
      if (language !== 'ar') unused.push('many');
      for (const form of plurals)
        if (!unused.includes(form)) expect(all.has(`${base}_${form}`), `${language} ${base}_${form}`).toBe(true);
    }
  });

  it.each(languages)('%s keeps the placeholders of English', (language) => {
    const source = new Map(strings(resources.en).map(([key, text]) => [key.replace(PLURAL, ''), text]));
    for (const [key, text] of strings(resources[language])) {
      const base = key.replace(PLURAL, '').replace(/_\d+$/, '');
      // A language may spell out "one" or "two" instead of the count.
      const expected = placeholders(source.get(base)!).filter((name) => name !== 'count');
      expect(placeholders(text).filter((name) => name !== 'count'), `${language} ${key}`).toEqual(expected);
    }
  });
});

describe('translateIn', () => {
  it('picks the plural form of the language', () => {
    expect(translateIn('en', 'addon.posted', { count: 1 })).toBe('Posted 1 recurring transaction');
    expect(translateIn('en', 'addon.posted', { count: 3 })).toBe('Posted 3 recurring transactions');
    expect(translateIn('ar', 'describe.every.days', { count: 2 })).toBe('كل يومين');
    expect(translateIn('ar', 'describe.every.days', { count: 5 })).toBe('كل 5 أيام');
    expect(translateIn('ja', 'addon.posted', { count: 1 })).toBe('1 件の定期取引を記録しました');
  });

  it('prefers a string for the context', () => {
    expect(translateIn('it', 'describe.nth.1', { weekday: 'domenica', context: 0 })).toBe('la prima domenica');
    expect(translateIn('it', 'describe.nth.1', { weekday: 'lunedì', context: 1 })).toBe('il primo lunedì');
  });

  it('falls back to English, then to the key', () => {
    expect(translateIn('de', 'missing.key')).toBe('missing.key');
  });

  it('maps host codes onto the languages it has', () => {
    expect(resolveLanguage('fr-CA')).toBe('fr');
    expect(resolveLanguage('zh-TW')).toBe('zh-Hant');
    expect(resolveLanguage('zh-Hans-TW')).toBe('zh');
    expect(resolveLanguage('nl')).toBe('en');
    expect(resolveLanguage('')).toBe('en');
  });
});

describe('describeRecurrence', () => {
  const rule = (change: Partial<Recurrence>): Recurrence => ({
    unit: 'month', every: 1, weekdays: [], monthDays: [1], nth: null, weekend: 'keep', end: { kind: 'never' },
    ...change,
  });
  const say = (language: Language, change: Partial<Recurrence>, start = '2026-03-05') =>
    describeRecurrence(rule(change), start, (key, values) => translateIn(language, key, values), language);

  it('reads naturally in English', () => {
    expect(say('en', { monthDays: [1, 15, 31] })).toBe('Every month on day 1, day 15, and the last day');
    expect(say('en', { unit: 'week', every: 2, weekdays: [3, 1] })).toBe('Every 2 weeks on Mon and Wed');
    expect(say('en', { unit: 'year', nth: { week: -1, weekday: 5 }, end: { kind: 'after', count: 3 } })).toBe(
      'Every year on the last Friday in March, 3 times',
    );
  });

  it('follows the word order of other languages', () => {
    expect(say('de', { unit: 'year', monthDays: [5] })).toBe('Jährlich im März am 5.');
    expect(say('ja', { unit: 'year', monthDays: [5] })).toBe('毎年3月5日');
    expect(say('zh', { nth: { week: 1, weekday: 1 } })).toBe('每月第一个星期一');
    expect(say('pt', { nth: { week: 1, weekday: 6 } })).toBe('Todo mês no primeiro sábado');
  });
});
