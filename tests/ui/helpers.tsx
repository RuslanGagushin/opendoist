import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { Task } from '../../src/api/types';

/** Draws a component on the page; returns what removes it. */
export function render(node: ReactNode): () => void {
  const root = createRoot(document.getElementById('root')!);
  act(() => root.render(node));
  return () => act(() => root.unmount());
}

export const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T>(sel);

/** Types into a field the way React sees a user do it. */
export function type(sel: string, value: string) {
  const el = $<HTMLTextAreaElement>(sel)!;
  act(() => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value')!.set!.call(el, value);
    el.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
}

export const task = (fields: Partial<Task>): Task => ({
  id: 'a', title: 'Title', description: '', project_id: null, section_id: null, parent_id: null, priority: 4, due: null, deadline: null,
  labels: [], recurrence: null, position: 1, completed_at: null, deleted_at: null, created_at: 1, ...fields,
});
