// What the Tasks screens are given (0.8.1 spec §6): pure types, free of server-only code so components can import them.
// Built on the server by lib/tasks/queries.ts.

export type TaskState = "not_started" | "in_progress" | "complete";
/** The stored state, or "overdue": derived at read time from the due date and the store's today (status.ts). */
export type TaskStatus = TaskState | "overdue";

/** Where the floor stands for a task's link: set only counts when the mark belongs to the version now published. */
export type TaskFloor =
  | { kind: "planogram"; published: number | null; set: { at: Date; by: string } | null }
  | { kind: "adjustment"; state: "draft" | "published" | "ended"; set: { at: Date; by: string } | null };

export type TaskRow = {
  id: string;
  title: string;
  note: string | null;
  state: TaskState;
  /** A calendar day. */
  dueDate: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  completedByName: string | null;
  /** The published number the completion marked set (a linked planogram task). */
  setVersion: number | null;
  createdByName: string;
  createdAt: Date;
  version: number;
  /** Who it is assigned to; null when no one, or when their account is gone. */
  assigneeId: string | null;
  assigneeName: string | null;
  /** The assignee has no `member` row in the store now: read as Unassigned ("Left the store: Sam Lee"). */
  leftStore: boolean;
  planogramId: string | null;
  adjustmentId: string | null;
  /** The fixture the planogram is on, and the name the app shows for it ("Table 1"). */
  fixtureId: string | null;
  fixtureName: string | null;
  floor: TaskFloor | null;
};

/** What 0.8.2's scheduler reads of a task (packages/scheduler): no link or sheet detail. */
export type TaskSource = { id: string; title: string; assigneeId: string | null; assigneeName: string | null; dueDate: string | null; state: TaskState };

/** A person the picker offers. */
export type Person = { userId: string; name: string };

/** What the link picker offers for one planogram. */
export type LinkChoice = {
  planogramId: string;
  fixtureId: string;
  name: string;
  publishedVersion: number | null;
  dueDate: string | null;
  /** The Quick Adjust "Its Quick Adjust" means: the open draft, else the published one (spec §11 Q16). */
  adjustmentId: string | null;
};

/** The form's value. */
export type TaskLink = { planogramId: string; adjustmentId: string | null };

/** Who is acting, from the session (never from the browser): `manages` = holds tasks.manage. */
export type TaskActor = { id: string; name: string; manages: boolean };

export type TaskOutcome<T extends object = object> = ({ status: "saved" } & T) | { status: "refused"; message: string };
