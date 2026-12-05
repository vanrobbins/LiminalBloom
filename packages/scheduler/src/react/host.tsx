// What the sheets need from the app that hosts them (0.8.4b): the server actions, which a package can't import, and a
// slot for the task links (only Liminal Bloom has tasks). The app wraps the screen in `ScheduleHostProvider`.

"use client";

import { createContext, useContext, type ReactNode } from "react";

import type { ScheduleTaskSource } from "../model";
import type { CategoriesResult, CreateResult, DeleteResult, SaveResult } from "../server-types";

export type ScheduleActions = {
  saveDay: (input: unknown) => Promise<SaveResult>;
  createDay: (input: unknown) => Promise<CreateResult>;
  deleteDay: (input: unknown) => Promise<DeleteResult>;
  saveCategories: (input: unknown) => Promise<CategoriesResult>;
};

export type TaskLinksProps = {
  source: ScheduleTaskSource;
  linked: readonly string[];
  /** Task ids already linked to a block this week. */
  scheduled: ReadonlySet<string>;
  /** Names of the people in the block, for the mismatch line. */
  memberNames: ReadonlySet<string>;
  readOnly: boolean;
  onChange: (ids: string[]) => void;
};

export type ScheduleHost = { actions: ScheduleActions; renderTaskLinks?: (props: TaskLinksProps) => ReactNode };

const HostContext = createContext<ScheduleHost | null>(null);

export function ScheduleHostProvider({ children, ...host }: ScheduleHost & { children: ReactNode }) {
  return <HostContext.Provider value={host}>{children}</HostContext.Provider>;
}

export function useScheduleHost(): ScheduleHost {
  const host = useContext(HostContext);
  if (!host) throw new Error("Wrap the schedule in ScheduleHostProvider.");
  return host;
}
