// Shapes of the OpenTodo /api/v1 resources this client uses.
// The server only adds fields within 1.x, so every type keeps an index signature
// and unknown fields are carried through untouched.

export interface Due {
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM
  tz?: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  project_id: string | null;
  section_id: string | null;
  parent_id: string | null;
  priority: 1 | 2 | 3 | 4; // 1 highest, 4 default
  due: Due | null;
  deadline: string | null;
  labels: string[];
  recurrence: string | null;
  position: number;
  completed_at: number | null;
  deleted_at: number | null;
  created_at: number;
  assignee_id?: string | null;
  estimate_minutes?: number | null;
  skipped?: boolean;
  [k: string]: unknown;
}

export interface Project {
  id: string;
  name: string;
  color: string;
  position: number;
  archived: boolean;
  parent_id: string | null;
  description?: string;
  icon?: string | null;
  deleted_at: number | null;
  created_at: number;
  [k: string]: unknown;
}

export interface Section {
  id: string;
  name: string;
  project_id: string;
  position: number;
  color: string | null;
  deleted_at: number | null;
  created_at: number;
  [k: string]: unknown;
}

export interface Label {
  id: string;
  name: string;
  color: string;
  position: number;
  deleted_at: number | null;
  created_at: number;
  [k: string]: unknown;
}

export interface Reminder {
  id: string;
  task_id: string;
  kind: 'relative' | 'absolute' | 'deadline' | 'arrive' | 'leave';
  offset_minutes: number | null; // relative: from the due time; deadline: from 09:00 on the deadline
  fire_at: number | null; // unix ms; the server fills it in for relative and deadline kinds
  dismissed_at: number | null;
  deleted_at: number | null;
  created_at: number;
  [k: string]: unknown;
}

export interface Comment {
  id: string;
  task_id: string;
  author_id: string;
  body: string;
  parent_id: string | null;
  created_at: number;
  edited_at: number | null;
  deleted_at: number | null;
  [k: string]: unknown;
}

export interface User {
  id: string;
  email: string;
  name?: string;
  [k: string]: unknown;
}

export interface QuickAddChip {
  kind: string;
  text: string;
  start: number;
  end: number;
}

export interface QuickAddResult {
  title: string;
  fields: {
    due?: Due;
    deadline?: string;
    project_id?: string;
    priority?: 1 | 2 | 3 | 4;
    recurrence?: string;
    estimate_minutes?: number;
    labels?: { id?: string; name: string }[];
    [k: string]: unknown;
  };
  chips: QuickAddChip[];
  unmatched: string[];
}

/** One field write in the server's op log (POST /api/v1/sync). */
export interface SyncOp {
  id: string;
  entity: string; // task, project, section, label, reminder, and others this client skips
  entityId: string;
  field: string;
  value: unknown;
  ts: number; // hybrid logical clock, unix ms
  device: string;
  [k: string]: unknown;
}

export interface SyncPage {
  ops: SyncOp[];
  cursor: number;
  hasMore: boolean;
  generation?: string; // changes when the server is restored from a backup
  purged?: { entity: string; entityId: string }[];
  [k: string]: unknown;
}
