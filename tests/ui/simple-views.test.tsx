import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { App } from '../../src/App';
import { todayYmd } from '../../src/lib/dates';
import { useStore } from '../../src/store/store';
import { CalendarView } from '../../src/views/Calendar';
import { $, render, task } from './helpers';

const project = { id: 'p', name: 'Home', color: '#16a34a', parent_id: null, archived: false, position: 1 } as never;
const month = () => new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

function width(px: number) {
  const before = window.innerWidth;
  Object.defineProperty(window, 'innerWidth', { value: px, configurable: true });
  return () => Object.defineProperty(window, 'innerWidth', { value: before, configurable: true });
}

test('the calendar in simple mode: the month as the title, today in words, the time inside the entry', () => {
  const back = width(1280);
  act(() =>
    useStore.setState({
      simple: false,
      view: { kind: 'calendar' },
      projects: [project],
      detailTaskId: null,
      tasks: [task({ id: 'a', title: 'Water', project_id: 'p', due: { date: todayYmd(), time: '23:59' } }), task({ id: 'b', title: 'Lamp' })],
    }),
  );
  const remove = render(<CalendarView />);
  const plate = () => $('.cal-tasks [data-task-id=a]')!;
  const plan = () => $('.view-h > .btn')!;
  assert.equal($('h1')!.textContent, 'Calendar');
  assert.match(plan().textContent!, /Unscheduled \(1\)/);
  assert.equal($('.cal-today-word'), null);
  assert.equal(plate().textContent, 'Water23:59');

  act(() => useStore.setState({ simple: true }));
  assert.equal($('h1')!.textContent, month());
  assert.equal(plan().textContent, 'To plan 1');
  assert.equal($('.cal-today-word')!.closest('.cal-cell')!.className.includes('today'), true);
  assert.equal(plate().textContent, '23:59 Water');
  assert.equal(plate().querySelector('.cal-task-dot')!.getAttribute('aria-hidden'), 'true');
  // ‹ today ›, in the order they are seen
  assert.deepEqual(
    [...document.querySelectorAll('.cal-head-nav button')].map((b) => b.getAttribute('aria-label') ?? b.textContent),
    ['Previous month', 'Today', 'Next month'],
  );

  act(() => plan().click());
  assert.equal($('.cal-plan')!.getAttribute('aria-label'), 'To plan');
  act(() => plate().click());
  assert.equal(useStore.getState().detailTaskId, 'a');
  act(() => useStore.setState({ simple: false, detailTaskId: null }));
  remove();
  back();
});

test('a phone in simple mode adds a task from the line over the tabs, not from a round button', () => {
  const back = width(390);
  act(() => useStore.setState({ simple: false, token: 't', view: { kind: 'browse' }, tasks: [], projects: [], pull: async () => {} } as never));
  const remove = render(<App />);
  const name = $('.fab')!.getAttribute('aria-label');
  assert.equal($('.add-line'), null);

  act(() => useStore.setState({ simple: true }));
  assert.equal($('.fab'), null);
  assert.equal($('.add-line')!.getAttribute('aria-label'), name);
  assert.match($('.add-line')!.textContent!, /Add a task/);
  act(() => $('.add-line')!.click());
  assert.equal(useStore.getState().quickAdd.open, true);
  act(() => useStore.setState({ quickAdd: { open: false } }));

  // the tabs keep their names and say which is current
  assert.deepEqual([...document.querySelectorAll('.tabbar button')].map((b) => b.textContent), ['Today', 'Upcoming', 'Calendar', 'Lists']);
  assert.equal($('.tabbar [aria-current=page]')!.textContent, 'Lists');
  act(() => useStore.setState({ simple: false, token: null }));
  remove();
  back();
});
