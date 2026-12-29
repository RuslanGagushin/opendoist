// The screen on show, and its place in the address (#/…).

export type View =
  | { kind: 'inbox' }
  | { kind: 'today' }
  | { kind: 'upcoming' }
  | { kind: 'calendar' }
  | { kind: 'filters' }
  | { kind: 'completed' }
  | { kind: 'browse' }
  | { kind: 'search'; q: string }
  | { kind: 'project'; id: string }
  | { kind: 'label'; id: string };

export function viewFromHash(): View {
  const h = location.hash.replace(/^#\/?/, '');
  const [kind, ...rest] = h.split('/');
  let arg: string;
  try {
    arg = decodeURIComponent(rest.join('/'));
  } catch {
    return { kind: 'today' };
  }
  switch (kind) {
    case 'inbox':
    case 'today':
    case 'upcoming':
    case 'calendar':
    case 'filters':
    case 'completed':
    case 'browse':
      return { kind };
    case 'project':
    case 'label':
      if (arg) return { kind, id: arg };
      break;
    case 'search':
      return { kind: 'search', q: arg };
  }
  return { kind: 'today' };
}

export function hashOf(v: View): string {
  if (v.kind === 'project' || v.kind === 'label') return `#/${v.kind}/${encodeURIComponent(v.id)}`;
  if (v.kind === 'search') return `#/search/${encodeURIComponent(v.q)}`;
  return `#/${v.kind}`;
}

/** The deepest entry of this tab's history: what Forward can still reach. Session storage outlives a reload, as the history does. */
const AHEAD = 'ot.navMax';

export function pushView(v: View) {
  const depth = navDepth() + 1;
  history.pushState({ otDepth: depth }, '', hashOf(v));
  try {
    sessionStorage.setItem(AHEAD, String(depth));
  } catch {
    // no storage: Forward stays off
  }
}

/** Whether Forward leads anywhere. */
export function canGoForward(): boolean {
  try {
    return Number(sessionStorage.getItem(AHEAD) ?? 0) > navDepth();
  } catch {
    return false;
  }
}

/** How many in-app screens can be gone back through (entries this app pushed). */
export function navDepth(): number {
  const d = (history.state as { otDepth?: number } | null)?.otDepth;
  return typeof d === 'number' ? d : 0;
}
