import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from './en.ts';
import { createI18n, resolveLanguage } from './index.ts';
import { ru } from './ru.ts';

test('language uses a supported platform locale, then the browser locale, then Russian', () => {
  assert.equal(resolveLanguage('EN-GB', 'ru-RU'), 'en');
  assert.equal(resolveLanguage('tr', 'en-US'), 'en');
  assert.equal(resolveLanguage(undefined, 'ru-RU'), 'ru');
  assert.equal(resolveLanguage(undefined, 'fr-FR'), 'ru');
  assert.equal(resolveLanguage(), 'ru');
});

test('difficulty names come from IDs and messages substitute their parameters', () => {
  const russian = createI18n('ru');
  const english = createI18n('en');
  assert.equal(russian.difficultyName('medium'), 'Средний');
  assert.equal(english.difficultyName('medium'), 'Medium');
  assert.equal(english.t('status.hint', { value: 81, row: 9, col: 1 }), 'Hint: 81 goes in row 9, column 1.');
  assert.match(russian.t('status.mistakes', { wrong: 0, empty: 9 }), /Ошибок: 0.*Пустых клеток: 9/);
});

test('both dictionaries use the same placeholders for each message', () => {
  const placeholders = (message: string) => (message.match(/\{\w+\}/g) ?? []).sort();
  for (const key of Object.keys(ru) as (keyof typeof ru)[]) {
    assert.deepEqual(placeholders(en[key]), placeholders(ru[key]), key);
  }
});

test('calendar dates use the selected language', () => {
  const date = new Date(2026, 11, 21);
  assert.match(createI18n('ru').fullDate(date), /декабря/);
  assert.match(createI18n('en').fullDate(date), /December/);
  assert.match(createI18n('ru').archiveDate(date), /дек.*пн/);
  assert.match(createI18n('en').archiveDate(date), /Mon.*Dec/);
});
