import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { member } from "@/db/auth-schema";
import { dropPeople } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";
import { eq } from "drizzle-orm";

import { homeTasks } from "./hub";
import { addTask, assigned, taskStore } from "./test-tasks";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const TODAY = "2026-12-03";
const titles = (rows: { title: string }[] | undefined) => rows?.map((r) => r.title);

describe("homeTasks", () => {
  it("reads nothing when neither card is wanted", async () => {
    const s = await taskStore("th-none");
    await addTask(s, assigned(s.worker));
    expect(await homeTasks(s.store, s.worker.id, TODAY, { yours: false, team: false })).toEqual({ yours: null, team: null });
  });

  it("gives the viewer their own open tasks in order, five of them, and the whole count", async () => {
    const s = await taskStore("th-yours");
    for (let i = 0; i < 7; i++) await addTask(s, { ...assigned(s.worker), title: `Job ${i}`, dueDate: `2026-12-1${i}` });
    await addTask(s, { ...assigned(s.other), title: "Not mine" });
    await addTask(s, { ...assigned(s.worker), title: "Done", state: "complete", completedAt: new Date(), completedByName: "Wes" });
    const { yours, team } = await homeTasks(s.store, s.worker.id, TODAY, { yours: true, team: false });
    expect(team).toBeNull();
    expect(titles(yours?.rows)).toEqual(["Job 0", "Job 1", "Job 2", "Job 3", "Job 4"]);
    expect(yours).toMatchObject({ total: 7, today: TODAY });
  });

  it("gives a manager the team's open tasks that are not theirs: overdue, then unassigned, then due soonest", async () => {
    const s = await taskStore("th-team");
    await addTask(s, { ...assigned(s.manager), title: "Mine" });
    await addTask(s, { ...assigned(s.worker), title: "Soon", dueDate: "2026-12-04" });
    await addTask(s, { ...assigned(s.worker), title: "Later", dueDate: "2026-12-20" });
    await addTask(s, { title: "Nobody's" });
    await addTask(s, { ...assigned(s.other), title: "Overdue", dueDate: "2026-12-01" });
    const { team, yours } = await homeTasks(s.store, s.manager.id, TODAY, { yours: true, team: true });
    expect(titles(team?.rows)).toEqual(["Overdue", "Nobody's", "Soon", "Later"]);
    expect(team).toMatchObject({ total: 4, overdue: 1, unassigned: 1 });
    expect(titles(yours?.rows)).toEqual(["Mine"]);
  });

  it("counts a task whose assignee left the store as unassigned", async () => {
    const s = await taskStore("th-left");
    await addTask(s, { ...assigned(s.worker), title: "Orphan" });
    await db.delete(member).where(eq(member.userId, s.worker.id));
    const { team } = await homeTasks(s.store, s.manager.id, TODAY, { yours: false, team: true });
    expect(team).toMatchObject({ unassigned: 1, total: 1 });
  });

  it("never reads another store's tasks", async () => {
    const a = await taskStore("th-iso-a");
    const b = await taskStore("th-iso-b");
    await addTask(b, { title: "Theirs" });
    const { team } = await homeTasks(a.store, a.manager.id, TODAY, { yours: true, team: true });
    expect(team?.total).toBe(0);
  });
});
