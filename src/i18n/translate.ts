import type { AddonTranslationBundle } from '@wealthfolio/addon-sdk';
import { resources } from './resources';

export type Values = Record<string, string | number>;
export type Translate = (key: string, values?: Values) => string;

/** Text to show later, translated in whatever language is current by then. */
export type Message = { key: string; values?: Values } | { text: string };

export type Language = keyof typeof resources;
export const DEFAULT_LANGUAGE: Language = 'en';

/** Maps a host language code onto one this add-on has strings for. */
export function resolveLanguage(code: string | undefined): Language {
  if (!code) return DEFAULT_LANGUAGE;
  if (code in resources) return code as Language;
  const parts = code.toLowerCase().split(/[-_]/);
  if (parts[0] === 'zh' && !parts.includes('hans') && parts.some((p) => ['hant', 'tw', 'hk', 'mo'].includes(p)))
    return 'zh-Hant';
  return parts[0] in resources ? (parts[0] as Language) : DEFAULT_LANGUAGE;
}

let hostLanguage: string | undefined;

/** Called by `useT`, which learns the host language from the SDK. */
export function setLanguage(code: string) {
  hostLanguage = code;
}

/**
 * The host language. The SDK only tells React components, but the sandbox also
 * keeps `<html lang>` on it, which the runner and toasts can read at any time.
 */
export function currentLanguage(): Language {
  const documentLanguage = typeof document === 'undefined' ? '' : document.documentElement.lang;
  return resolveLanguage(documentLanguage || hostLanguage);
}

/** The locale for `Intl`, which knows `pt` best as Brazilian. */
export const intlLocale = (language: Language = currentLanguage()) => (language === 'pt' ? 'pt-BR' : language);

function lookup(bundle: AddonTranslationBundle, key: string): string | undefined {
  let node: string | AddonTranslationBundle | undefined = bundle;
  for (const part of key.split('.')) node = typeof node === 'object' ? node[part] : undefined;
  return typeof node === 'string' ? node : undefined;
}

const interpolate = (text: string, values?: Values) =>
  text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name: string) => (values && name in values ? String(values[name]) : match));

/**
 * Translates like i18next: `count` picks a plural form (`key_one`, `key_few`, …,
 * falling back to `key_other`), `context` prefers `key_<context>`, and
 * `{{name}}` takes a value. Missing strings fall back to English.
 */
export function translateIn(language: Language, key: string, values?: Values): string {
  for (const lang of [language, DEFAULT_LANGUAGE]) {
    const bundle = resources[lang] as AddonTranslationBundle;
    const candidates: string[] = [];
    if (values?.context !== undefined) candidates.push(`${key}_${values.context}`);
    if (typeof values?.count === 'number') {
      candidates.push(`${key}_${new Intl.PluralRules(intlLocale(lang)).select(values.count)}`, `${key}_other`);
    }
    candidates.push(key);
    for (const candidate of candidates) {
      const text = lookup(bundle, candidate);
      if (text !== undefined) return interpolate(text, values);
    }
  }
  return key;
}

export const translate: Translate = (key, values) => translateIn(currentLanguage(), key, values);

export const render = (message: Message, t: Translate = translate) =>
  'text' in message ? message.text : t(message.key, message.values);

/** Capitalizes text that `Intl` writes in lower case, for use as a label. */
export const capitalize = (text: string, language: Language = currentLanguage()) =>
  text.charAt(0).toLocaleUpperCase(intlLocale(language)) + text.slice(1);
