import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { TaskDetail } from '../../src/components/TaskDetail';
import { useStore } from '../../src/store/store';
import { $, render, task, type } from './helpers';

const value = (sel: string) => $<HTMLTextAreaElement>(sel)!.value;
const arrives = (fields: Parameters<typeof task>[0]) => act(() => useStore.setState({ tasks: [task(fields), task({ id: 'b', title: 'Other' })] }));

test('a change from elsewhere does not erase what is being typed', () => {
  arrives({});
  useStore.setState({ token: 'x', detailTaskId: 'a' });
  const remove = render(<TaskDetail />);

  type('.ttitle', 'Title, typed here');
  arrives({ description: 'From another device' });
  assert.equal(value('.ttitle'), 'Title, typed here');
  assert.equal(value('.tdesc'), 'From another device');

  type('.tdesc', 'Typed here too');
  arrives({ title: 'Renamed elsewhere', description: 'Changed again' });
  assert.equal(value('.ttitle'), 'Title, typed here');
  assert.equal(value('.tdesc'), 'Typed here too');

  act(() => useStore.setState({ detailTaskId: 'b' }));
  assert.equal(value('.ttitle'), 'Other');
  assert.equal(value('.tdesc'), '');
  remove();
});

test('fields nobody is typing in follow the task', () => {
  arrives({});
  useStore.setState({ detailTaskId: 'a' });
  const remove = render(<TaskDetail />);
  arrives({ title: 'Renamed elsewhere', description: 'Described elsewhere' });
  assert.equal(value('.ttitle'), 'Renamed elsewhere');
  assert.equal(value('.tdesc'), 'Described elsewhere');
  remove();
});
