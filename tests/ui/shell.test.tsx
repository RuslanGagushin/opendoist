import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { OfflineBanner } from '../../src/App';
import { ErrorBoundary } from '../../src/components/ErrorBoundary';
import { useStore } from '../../src/store/store';
import { $, render } from './helpers';

test('a screen that fails to draw leaves a message and a way back, not a blank page', (t) => {
  t.mock.method(console, 'error', () => {});
  const swallow = (e: Event) => e.preventDefault();
  window.addEventListener('error', swallow);
  const Broken = () => {
    throw new Error('broken');
  };
  const remove = render(
    <ErrorBoundary>
      <Broken />
    </ErrorBoundary>,
  );
  assert.match($('[role=alert]')!.textContent!, /Something went wrong/);
  assert.equal(document.querySelectorAll('[role=alert] button').length, 2);
  remove();
  window.removeEventListener('error', swallow);
});

test('the banner names a change the server keeps failing on, even when the server answers otherwise', () => {
  const remove = render(<OfflineBanner />);
  assert.equal($('.banner')!.hidden, true);
  act(() => useStore.setState({ offline: false, pending: 2, stuck: { id: 'op', text: 'Buy milk' } }));
  assert.match($('.banner')!.textContent!, /“Buy milk”.*2 changes.*Skip it/);
  remove();
});
