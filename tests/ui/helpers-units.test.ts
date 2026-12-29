import assert from 'node:assert/strict';
import { test } from 'node:test';
import { plainAddress } from '../../src/api/client';
import { parseMinutes } from '../../src/lib/dates';
import { createElement } from 'react';
import { hasMarks, plainText, Rich } from '../../src/lib/markdown';
import { $, render } from './helpers';
import { search } from '../../src/lib/search';
import { byTime } from '../../src/store/store';
import { task } from './helpers';

test('an address in the home network has a form without encryption, any other has none', () => {
  for (const [typed, plain] of [
    ['192.168.1.5:8080', 'http://192.168.1.5:8080'], ['todo.local/', 'http://todo.local'], ['localhost:3000', 'http://localhost:3000'],
    ['nas', 'http://nas'], ['[::1]:80', 'http://[::1]:80'], ['todo.example.com', null], ['8.8.8.8', null], ['172.32.0.1', null], ['https://nas', null], ['', null],
  ] as const) assert.equal(plainAddress(typed), plain, typed);
});

test('a typed length', () => {
  for (const [typed, min] of [['1h 20m', 80], ['1:20', 80], ['1.5h', 90], ['45', 45], ['45 min', 45], ['2 hours', 120], ['', null], ['soon', null], ['0', null], ['30h', null]] as const)
    assert.equal(parseMinutes(typed), min, typed);
});

test('marks go from a preview; names with underscores and sums stay', () => {
  assert.equal(plainText('# Plan\n- **one** and `two`\n[site](https://a.b)'), 'Plan\n• one and two\nsite');
  for (const s of ['snake_case_name', '2 * 3 * 4', 'a - b', '#tag', 'plain']) assert.ok(!hasMarks(s), s);
});

test('search reads labels, "#project" and "@label"', () => {
  const p = [{ id: 'l', name: 'Trip to Lisbon' }, { id: 'w', name: 'Work' }] as never;
  const labels = [{ id: 'e', name: 'errand' }] as never;
  const tasks = [task({ id: '1', title: 'Hotel', project_id: 'l' }), task({ id: '2', title: 'Hotel bill', project_id: 'w', labels: ['e'] }), task({ id: '3', title: 'Other' })];
  const ids = (q: string) => search(q, { tasks, projects: p, labels }).tasks.map((x) => x.id);
  assert.deepEqual([ids('hotel'), ids('#Trip to Lisbon hotel'), ids('hotel #wo'), ids('@err'), ids('errand'), ids('#')], [['1', '2'], ['1'], ['2'], ['2'], ['2'], []]);
});

test("a day's tasks go by time, then priority, then by hand", () => {
  const due = (time?: string) => ({ date: '2030-01-01', ...(time ? { time } : {}) });
  const list = [task({ id: 'd', position: 1, due: due() }), task({ id: 'c', position: 2, priority: 1, due: due() }), task({ id: 'b', position: 3, due: due('09:00') })];
  assert.deepEqual(list.sort(byTime).map((x) => x.id), ['b', 'c', 'd']);
});

test('a description says its lists, headings and quotes', () => {
  const remove = render(createElement(Rich, { text: '# Goals\n- One\n  - Inner\n- Two\n1. First\n2. Second\n> Calm\n> Quiet\nEnd' }));
  const root = $('#root')!;
  assert.equal(root.querySelector('[role=heading]')!.textContent, 'Goals');
  assert.equal(root.querySelectorAll('ul').length, 2);
  assert.equal(root.querySelector('ul > li ul > li')!.textContent, '•Inner');
  assert.equal($('#root > ul')!.children.length, 2);
  assert.equal($('#root > ol')!.children.length, 2);
  assert.equal($('blockquote')!.children.length, 2);
  remove();
});
