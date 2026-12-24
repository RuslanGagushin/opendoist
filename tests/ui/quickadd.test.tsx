import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TaskEditor } from '../../src/components/TaskEditor';
import { markedChips, parseQuickAdd } from '../../src/lib/quickadd';
import { $, render, type } from './helpers';

const line = 'Call mum tomorrow 5pm p1';
const local = parseQuickAdd(line, { projects: [], sections: [], labels: [] }, new Date(2026, 11, 24));
const marked = (chips: { start: number; end: number }[]) => chips.map((c) => line.slice(c.start, c.end)).sort();
// what the server answers: one "due" chip over the date's words alone
const server = (time?: string) => ({
  ...local,
  fields: { ...local.fields, due: { date: '2026-12-25', ...(time ? { time } : {}) } },
  chips: [{ kind: 'due', text: 'Fri 25 Dec 17:00', start: 9, end: 17 }, { kind: 'priority', text: 'P1', start: 22, end: 24 }],
});

test('the time is marked in the line with its date', () => {
  assert.deepEqual(marked(markedChips(local, local)), ['5pm', 'p1', 'tomorrow']);
  assert.deepEqual(marked(markedChips(server('17:00'), local)), ['5pm', 'p1', 'tomorrow']);
});

test('a time the server did not read is not marked', () => {
  assert.deepEqual(marked(markedChips(server(), local)), ['p1', 'tomorrow']);
  assert.deepEqual(marked(markedChips(server('05:00'), local)), ['p1', 'tomorrow']);
});

test('a new task opens bare; the rest comes with the first letter and stays', () => {
  const remove = render(<TaskEditor mode="new" initial={{}} onSubmit={() => {}} onCancel={() => {}} />);
  assert.ok($('.editor.bare'));
  type('.hl-wrap input', 'C');
  assert.equal($('.editor.bare'), null);
  type('.hl-wrap input', '');
  assert.equal($('.editor.bare'), null);
  remove();
});
