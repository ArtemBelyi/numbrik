import type { Difficulty } from '../core/types.ts';
import { en } from './en.ts';
import { ru } from './ru.ts';

const dictionaries = { ru, en };
type Language = keyof typeof dictionaries;
type MessageKey = keyof typeof ru;
type Params = Readonly<Record<string, string | number>>;

function supportedLanguage(tag?: string): Language | undefined {
  const language = tag?.trim().toLowerCase().split('-')[0];
  return language === 'ru' || language === 'en' ? language : undefined;
}

export function resolveLanguage(platformLanguage?: string, browserLanguage?: string): Language {
  return supportedLanguage(platformLanguage) ?? supportedLanguage(browserLanguage) ?? 'ru';
}

export function createI18n(language: Language) {
  const dictionary = dictionaries[language];
  const full = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', year: 'numeric' });
  const day = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short' });
  const weekday = new Intl.DateTimeFormat(language, { weekday: 'short' });

  function t(key: MessageKey, params?: Params): string {
    return dictionary[key].replace(/\{(\w+)\}/g, (placeholder: string, name: string) => {
      const value = params?.[name];
      return value === undefined ? placeholder : String(value);
    });
  }

  return {
    language,
    t,
    difficultyName: (difficulty: Difficulty) => t(`difficulty.${difficulty}`),
    fullDate: (date: Date) => full.format(date),
    archiveDate: (date: Date) => t('days.date', { date: day.format(date), weekday: weekday.format(date) }),
  };
}

export type I18n = ReturnType<typeof createI18n>;
