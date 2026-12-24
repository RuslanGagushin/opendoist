import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { BrowseView } from '../../src/components/Sidebar';
import { useStore } from '../../src/store/store';
import { $, render, task } from './helpers';

test('Lists counts a task the server sent without a project in the Inbox', () => {
  const bare = task({ id: 'b' });
  delete (bare as Partial<typeof bare>).project_id;
  act(() => useStore.setState({ tasks: [task({ id: 'a' }), bare] }));
  const remove = render(<BrowseView />);
  assert.equal($('.list-card .cnt')?.textContent ?? $('.list-card')!.textContent, '2');
  remove();
});
