import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { handleBack } from '../../src/lib/back';
import { t } from '../../src/lib/i18n';
import { useStore } from '../../src/store/store';
import { SearchView } from '../../src/views/Search';
import { $, render, task, type } from './helpers';

const rows = () => document.querySelectorAll('.task').length;

test('a search finds every match and says how many there are', () => {
  act(() => useStore.setState({ tasks: Array.from({ length: 250 }, (_, i) => task({ id: 't' + i, title: 'Report ' + i, position: i })) }));
  const remove = render(<SearchView q="report" />);
  assert.equal(rows(), 60);
  assert.equal($('[role=status]')!.textContent, '250 tasks');
  assert.match($('.task-pages')!.textContent!, /1–60 of 250 tasks/);
  const next = () => act(() => $<HTMLButtonElement>('.task-pages [aria-label="Next page"]')!.click());
  for (let i = 0; i < 4; i++) next();
  assert.match($('.task-pages')!.textContent!, /241–250 of 250/);
  assert.equal(rows(), 10);

  type('.search-field input', 'report 2'); // a new query starts over
  assert.match($('.task-pages')!.textContent!, /1–60 of 61/);
  type('.search-field input', 'report 249');
  assert.equal($('.task-pages'), null);
  assert.equal($('[role=status]')!.textContent, '1 task');
  type('.search-field input', 'zzz');
  assert.equal($('.empty h2')!.textContent, 'Nothing matches “zzz”');
  remove();
});

test('a name with "$&" is written as typed', () => {
  assert.equal(t('noResults', { q: '$& $1' }), 'Nothing matches “$& $1”');
});

test('typing a search keeps the way back', (tc) => {
  history.replaceState({ otDepth: 2 }, '', '#/search/');
  const back = tc.mock.method(history, 'back', () => {});
  const remove = render(<SearchView q="" />);
  type('.search-field input', 'report');
  assert.equal(location.hash, '#/search/report');
  assert.equal(handleBack(), true);
  assert.equal(back.mock.callCount(), 1);
  remove();
});
