import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import type { View } from '../../src/store/store';
import { useStore } from '../../src/store/store';
import { Header } from '../../src/views/shared';
import { $, render } from './helpers';

const views: View[] = [
  { kind: 'inbox' },
  { kind: 'today' },
  { kind: 'upcoming' },
  { kind: 'calendar' },
  { kind: 'browse' },
  { kind: 'filters' },
  { kind: 'completed' },
  { kind: 'project', id: 'p' },
  { kind: 'label', id: 'l' },
  { kind: 'search', q: '' },
];

test('every screen leads with the menu, which opens the sidebar, and has no Back', () => {
  const before = useStore.getState();
  for (const view of views) {
    act(() => useStore.setState({ view, sidebarOpen: false }));
    const remove = render(<Header title="Head" />);
    const first = $<HTMLButtonElement>('.view-h .icon-btn.round')!;
    assert.equal(first.getAttribute('aria-label'), 'Menu', view.kind);
    assert.equal($('[aria-label="Back"]'), null, view.kind);
    act(() => first.click());
    assert.equal(useStore.getState().sidebarOpen, true, view.kind);
    remove();
  }
  act(() => useStore.setState({ view: before.view, sidebarOpen: before.sidebarOpen }));
});
