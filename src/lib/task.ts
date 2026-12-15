import type { DateKey } from './time.ts';
import type { SiteNo } from './types.ts';

/** A piece of work the admin gives one staff member: "freezer saaf karna". */
export type Task = {
  id: string;
  empId: string;
  /** Kept on the task so the admin's list reads right even if the staff record changes later. */
  name: string;
  site: SiteNo | null;
  text: string;
  /** The day it is for. */
  due: DateKey;
  done: boolean;
  doneAt: number | null;
  createdAt: number | null;
};

/** Open tasks first (oldest day first, so what is overdue is on top), then finished ones, newest first. */
export function sortTasks(list: Task[]): Task[] {
  return [...list].sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return a.done ? (b.doneAt ?? 0) - (a.doneAt ?? 0) : a.due.localeCompare(b.due) || a.name.localeCompare(b.name);
  });
}

/** An open task whose day has passed. */
export function isOverdue(task: Pick<Task, 'done' | 'due'>, today: DateKey): boolean {
  return !task.done && task.due < today;
}
