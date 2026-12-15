// Two languages: Hinglish (Hindi in English letters, the app's original wording) and Hindi.
//
// Every sentence in the code is written in Hinglish and passed through t(). The Hinglish sentence
// is itself the lookup key, so a sentence with no Hindi entry still shows up readable.
// tests/logic.test.ts checks that every sentence handed to t() in the code has a Hindi entry.

import { HI } from './hi.ts';

export type Lang = 'hinglish' | 'hi';

export const LANGS: { value: Lang; label: string }[] = [
  { value: 'hinglish', label: 'Hinglish' },
  { value: 'hi', label: 'हिंदी' },
];

export function isLang(v: unknown): v is Lang {
  return v === 'hinglish' || v === 'hi';
}

let current: Lang = 'hinglish';

export function setLang(lang: Lang): void {
  current = lang;
}

export function getLang(): Lang {
  return current;
}

export type Params = Record<string, string | number>;

function fill(text: string, params?: Params): string {
  if (!params) return text;
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in params ? String(params[name]) : whole));
}

/** The sentence in a given language. Used for alerts written on one phone and read on another. */
export function tIn(lang: Lang, key: string, params?: Params): string {
  return fill(lang === 'hi' ? (HI[key] ?? key) : key, params);
}

/** The sentence in this phone's language. `{name}` style blanks are filled from `params`. */
export function t(key: string, params?: Params): string {
  return tIn(current, key, params);
}

/** Marks a sentence for translation without translating it yet (for lists built once at start-up). */
export function tk(key: string): string {
  return key;
}
