import type { Label, Project, Task } from '../api/types';
import { byPos, useStore } from '../store/store';

/** Opens the search screen; on it already, back to its field, with the query ready to be replaced. */
export function openSearch() {
  const s = useStore.getState();
  if (s.view.kind !== 'search') return s.go({ kind: 'search', q: '' });
  if (window.innerWidth < 768) s.set({ sidebarOpen: false });
  const field = document.querySelector<HTMLInputElement>('.search-field input');
  field?.focus();
  field?.select();
}

/**
 * Words match a task's name, description and labels, and the names of projects and labels.
 * "#name" keeps to tasks of such a project, "@name" to tasks with such a label.
 */
export function search(text: string, { tasks, projects, labels }: { tasks: Task[]; projects: Project[]; labels: Label[] }) {
  let words = text.trim().toLowerCase();
  const inProject: string[] = [];
  const withLabel: string[] = [];
  // Whole names first, so "#Trip to Lisbon" is one name and not a name and two words.
  const take = (sign: string, names: string[], out: string[]) => {
    for (const name of names.map((x) => x.toLowerCase()).sort((a, b) => b.length - a.length)) {
      const at = (' ' + words + ' ').indexOf(' ' + sign + name + ' ');
      if (at < 0 || !name) continue;
      words = words.slice(0, at) + words.slice(at + name.length + 1);
      out.push(name);
    }
    words = words.replace(new RegExp(`(^|\\s)${sign}(\\S+)`, 'g'), (_m, sp: string, name: string) => (out.push(name), sp));
  };
  take('#', projects.map((p) => p.name), inProject);
  take('@', labels.map((l) => l.name), withLabel);
  words = words.replace(/\s+/g, ' ').trim();
  if (!words && !inProject.length && !withLabel.length) return { tasks: [], projects: [], labels: [] };

  const projectName = new Map(projects.map((p) => [p.id, p.name.toLowerCase()]));
  const labelName = new Map(labels.map((l) => [l.id, l.name.toLowerCase()]));
  const only = !!words && !inProject.length && !withLabel.length;
  return {
    tasks: tasks
      .filter((x) => {
        if (x.skipped) return false;
        const own = (x.labels ?? []).map((id) => labelName.get(id) ?? '');
        return (
          (!words || x.title.toLowerCase().includes(words) || !!x.description?.toLowerCase().includes(words) || own.some((n) => n.includes(words))) &&
          inProject.every((n) => (projectName.get(x.project_id ?? '') ?? '').includes(n)) &&
          withLabel.every((n) => own.some((l) => l.includes(n)))
        );
      })
      .sort((a, b) => (a.completed_at ? 1 : 0) - (b.completed_at ? 1 : 0) || byPos(a, b)),
    projects: projects.filter((p) => (only ? p.name.toLowerCase().includes(words) : !words && inProject.some((n) => p.name.toLowerCase().includes(n)))),
    labels: labels.filter((l) => (only ? l.name.toLowerCase().includes(words) : !words && withLabel.some((n) => l.name.toLowerCase().includes(n)))),
  };
}
