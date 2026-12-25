import { Component, type ReactNode, type RefObject } from 'react';
import { reducedMotion } from './motion';

/**
 * Rows move only for what was done here: a change coming from the server must not shuffle the
 * list by itself. The store marks its own changes; React draws them before the next task runs.
 */
let local = false;
let unmark: ReturnType<typeof setTimeout> | undefined;
export function markLocalChange() {
  local = true;
  clearTimeout(unmark);
  unmark = setTimeout(() => (local = false), 0);
}

const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
const MS = 220;
/** More new rows than this at once is a different list, not new tasks. */
const MANY = 12;

interface Places {
  tops: Map<HTMLElement, number>;
  height: number;
  /** The row just dropped: it moves over the others. */
  lead?: HTMLElement;
}

interface Props {
  /** The rows, in order: a new string means that they changed. */
  order: string;
  /** What holds the rows, as its children. */
  root: RefObject<HTMLElement>;
  children: ReactNode;
}

/**
 * Slides a list's rows from where they stood to where they stand after a change; a new row fades
 * in, lit for a moment, and the list's card grows or shrinks along, so what is under it doesn't jump.
 * The page itself is up to date at once: nothing waits for the movement.
 */
export class RowMotion extends Component<Props> {
  private held: Places | null = null;

  private rows() {
    return [...(this.props.root.current?.children ?? [])].filter((el): el is HTMLElement => el.matches('.dnd-row, .task-wrap'));
  }

  private card() {
    return this.props.root.current?.closest<HTMLElement>('.task-group') ?? null;
  }

  private places(): Places {
    const top = this.props.root.current?.getBoundingClientRect().top ?? 0;
    return { tops: new Map(this.rows().map((el) => [el, el.getBoundingClientRect().top - top])), height: this.card()?.offsetHeight ?? 0 };
  }

  /**
   * A dropped row starts from under the finger or the pointer, not from its old place. Call it
   * before letting the row go; if the drop then changes nothing, the rows return.
   */
  hold(lead?: HTMLElement, top?: number) {
    if (reducedMotion()) return;
    this.held = { ...this.places(), lead };
    if (lead && top !== undefined) this.held.tops.set(lead, top - (this.props.root.current?.getBoundingClientRect().top ?? 0));
    // React draws the drop in a microtask, before this.
    setTimeout(() => (this.held = null), 0);
  }

  /** Nothing changed: back to their places. */
  release() {
    const from = this.held;
    this.held = null;
    if (from) this.play(from);
  }

  getSnapshotBeforeUpdate(prev: Props): Places | null {
    if (prev.order === this.props.order || !(local || this.held)) return null;
    const from = this.held ?? this.places();
    this.held = null;
    return from;
  }

  componentDidMount() {
    // The first task of a day or a section brings its card with it.
    if (local) this.enter(this.rows());
  }

  componentDidUpdate(_: Props, __: unknown, from: Places | null) {
    if (from) this.play(from);
  }

  private enter(rows: HTMLElement[]) {
    if (rows.length > MANY) return;
    const still = reducedMotion();
    for (const el of rows) {
      el.animate?.([{ opacity: 0, transform: still ? 'none' : 'translateY(-4px)' }, { opacity: 1, transform: 'none' }], { duration: MS, easing: 'ease-out' });
      el.querySelector('.task')?.animate?.([{ backgroundColor: 'var(--accent-soft)' }, { backgroundColor: 'transparent' }], { duration: 360, easing: 'ease-in' });
    }
  }

  private play(from: Places) {
    const card = this.card();
    const rows = this.rows();
    if (!card?.animate) return;
    // One change on top of another: `from` has the rows where they are seen, half-way.
    for (const el of [card, ...rows]) for (const a of el.getAnimations()) if (a.id === 'row-motion') a.cancel();
    const to = this.places();
    this.enter(rows.filter((el) => !from.tops.has(el)));
    if (reducedMotion()) return;
    const base = this.props.root.current!.getBoundingClientRect().top;
    const far = innerHeight / 2;
    for (const el of rows) {
      const was = from.tops.get(el);
      const now = to.tops.get(el)!;
      if (was === undefined || Math.abs(was - now) < 1) continue;
      const seen = (y: number) => base + y > -100 && base + y < innerHeight;
      if (!seen(was) && !seen(now)) continue;
      const dy = Math.max(-far, Math.min(far, was - now));
      const over = { backgroundColor: 'var(--bg-card)', ...(el === from.lead ? { zIndex: 5, boxShadow: 'var(--shadow)' } : {}) };
      el.animate([{ transform: `translateY(${dy}px)`, ...over }, { transform: 'none', ...over }], { id: 'row-motion', duration: MS, easing: EASE });
    }
    if (from.height && to.height && from.height !== to.height)
      card.animate([{ height: from.height + 'px', overflow: 'hidden' }, { height: to.height + 'px', overflow: 'hidden' }], { id: 'row-motion', duration: MS, easing: EASE });
  }

  render() {
    return this.props.children;
  }
}
