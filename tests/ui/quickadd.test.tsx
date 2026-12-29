import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import type { Due, QuickAddResult } from '../../src/api/types';
import { TaskEditor } from '../../src/components/TaskEditor';
import { addDays, todayYmd, ymd } from '../../src/lib/dates';
import { markedChips, parseQuickAdd, timeWithoutDay } from '../../src/lib/quickadd';
import { useStore, type NewTask } from '../../src/store/store';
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

/** Adds a line in an entry opened on a day; `answer` is the server's, none when offline. */
async function add(text: string, day: string, answer?: QuickAddResult) {
  useStore.setState({ token: 'x', client: (() => ({ parse: () => (answer ? Promise.resolve(answer) : Promise.reject(new Error('offline'))) })) as never });
  let saved: NewTask | undefined;
  const remove = render(<TaskEditor mode="new" initial={{ due: { date: day } }} onSubmit={(f) => void (saved = f)} onCancel={() => {}} />);
  type('.hl-wrap input', text);
  await act(async () => $<HTMLButtonElement>('.send-btn')!.click());
  remove();
  return saved!;
}
const today = todayYmd();
const tomorrow = ymd(addDays(new Date(), 1));
const answer = (text: string, words: string, due: Due, more: QuickAddResult['chips'] = []): QuickAddResult => ({
  title: 'Test task', fields: { due }, unmatched: [],
  chips: [{ kind: 'due', text: 'x', start: text.indexOf(words), end: text.indexOf(words) + words.length }, ...more],
});

test('a time alone keeps the day the entry was opened on', async () => {
  const line = 'Test task 23:00';
  assert.deepEqual((await add(line, '2030-03-02')).due, { date: '2030-03-02', time: '23:00' });
  // the server names today, or tomorrow for a time already past
  for (const date of [today, tomorrow]) {
    const saved = await add(line, '2030-03-02', answer(line, '23:00', { date, time: '23:00' }));
    assert.deepEqual([saved.title, saved.due], ['Test task', { date: '2030-03-02', time: '23:00' }]);
  }
  // on today, a time already past still means tomorrow
  assert.deepEqual((await add(line, today, answer(line, '23:00', { date: tomorrow, time: '23:00' }))).due, { date: tomorrow, time: '23:00' });
});

test('a typed day wins over the day the entry was opened on', async () => {
  const line = 'Test task tomorrow 23:00';
  const due = { date: tomorrow, time: '23:00' };
  assert.deepEqual((await add(line, '2030-03-02')).due, due);
  assert.deepEqual((await add(line, '2030-03-02', answer(line, 'tomorrow', due))).due, due);
});

test('which server answers are a time without a day', () => {
  const alone = (text: string, words: string, time: string, more?: QuickAddResult['chips']) => timeWithoutDay(text, answer(text, words, { date: today, time }, more));
  for (const [words, time] of [['at 5pm', '17:00'], ['by 9.30', '09:30'], ['at 5', '05:00'], ['noon', '12:00'], ['um 17:00', '17:00'], ['5 p.m.', '17:00'],
    ['at 23:00,', '23:00'], ['5pm;', '17:00'], ["at 5 o'clock", '05:00'], ['um 17 Uhr', '17:00'], ['à 17h', '17:00'], ['17h30', '17:30'], ['a las 5', '05:00'], ['w południe', '12:00']])
    assert.equal(alone('Call ' + words, words, time), true, words);
  assert.equal(alone('Call in 2 hours', 'in 2 hours', '17:00'), false);
  assert.equal(alone('Call 28 17:00', '28', '17:00'), false);
  assert.equal(alone('Call 28 dec 17:00', '28 dec', '17:00'), false);
  assert.equal(alone('Call tonight 23:00', '23:00', '23:00', [{ kind: 'evening', text: 'Evening', start: 5, end: 12 }]), false);
});

/** An open entry on a line, offline; `saved` gives what the last submit sent. */
function entry(text: string, state = {}, initial: Partial<NewTask> = {}) {
  useStore.setState({ token: 'x', projects: [], labels: [], client: (() => ({ parse: () => Promise.reject(new Error('offline')) })) as never, ...state });
  let saved: NewTask | undefined;
  const remove = render(<TaskEditor mode="new" initial={initial} onSubmit={(f) => void (saved = f)} onCancel={() => {}} />);
  type('.hl-wrap input', text);
  const press = (key: string) => act(async () => void $('.hl-wrap input')!.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
  return { remove, press, submit: () => act(async () => $<HTMLButtonElement>('.send-btn')!.click()), saved: () => saved };
}
const marks = () => [...document.querySelectorAll('.hl mark')].map((m) => m.textContent);

test('clearing a typed date gives its words back to the name; a date typed later counts', async () => {
  const e = entry('Read Sunday Times p2');
  assert.deepEqual(marks(), ['Sunday', 'p2']);
  act(() => $<HTMLButtonElement>('.chip-x')!.click());
  assert.deepEqual(marks(), ['p2']);
  await e.submit();
  assert.deepEqual([e.saved()!.title, e.saved()!.due, e.saved()!.priority], ['Read Sunday Times', null, 2]);
  type('.hl-wrap input', 'Read Sunday Times p2 tomorrow');
  assert.deepEqual(marks(), ['p2', 'tomorrow']);
  await e.submit();
  assert.deepEqual([e.saved()!.title, e.saved()!.due], ['Read Sunday Times', { date: tomorrow }]);
  e.remove();
});

test('the server gets a line without the words kept in the name, and they come back in the title', async () => {
  let asked = '';
  const parse = (l: string) => ((asked = l), Promise.resolve({ title: l.replace(' p2', ''), fields: { priority: 2 as const }, chips: [], unmatched: [] }));
  const e = entry('Read Sunday Times p2', { client: (() => ({ parse })) as never });
  act(() => $<HTMLButtonElement>('.chip-x')!.click());
  await e.submit();
  assert.ok(!asked.includes('Sunday') && asked.length === 'Read Sunday Times p2'.length);
  assert.equal(e.saved()!.title, 'Read Sunday Times');
  e.remove();
});

const named = (names: string[]) => names.map((name, i) => ({ id: name.toLowerCase(), name, color: '#808080', parent_id: null, archived: false, position: i, deleted_at: null, created_at: 1 }));

test('"#" and "@" offer names; Enter takes the first begun, and a name typed whole adds the task', async () => {
  let e = entry('Paint #ho', { projects: named(['Work', 'Home', 'Photos']) as never });
  assert.deepEqual([...document.querySelectorAll('.suggest .chip')].map((x) => x.textContent), ['Home', 'Photos']);
  await e.press('Enter');
  assert.equal($<HTMLInputElement>('.hl-wrap input')!.value, 'Paint #Home ');
  assert.equal(e.saved(), undefined);
  await e.press('Enter');
  assert.deepEqual([e.saved()!.title, e.saved()!.project_id], ['Paint', 'home']);
  e.remove();

  e = entry('Paint #Hme', { projects: named(['Home']) as never });
  assert.match($('.suggest-note')!.textContent!, /no project “Hme”/);
  await e.press('Enter');
  assert.equal(e.saved()!.title, 'Paint #Hme');
  e.remove();
});

test('Backspace right after a marked word keeps it in the name; the next one is an ordinary one', async () => {
  const e = entry('Buy cable p1');
  assert.deepEqual(marks(), ['p1']);
  const input = $<HTMLInputElement>('.hl-wrap input')!;
  input.setSelectionRange(input.value.length, input.value.length);
  const backspace = () => {
    const ev = new window.KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true });
    act(() => void input.dispatchEvent(ev));
    return ev.defaultPrevented;
  };
  assert.equal(backspace(), true);
  assert.deepEqual(marks(), []);
  assert.equal(backspace(), false);
  await e.submit();
  assert.deepEqual([e.saved()!.title, e.saved()!.priority], ['Buy cable p1', 4]);
  e.remove();
});
