import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { member } from "@/db/auth-schema";
import { db } from "@/db";
import { dropPeople } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";
import { addTask, adjustmentIn, assigned, taskStore } from "@/lib/tasks/test-tasks";

import { loadMyDay, myDayHub } from "./queries";
import { addBlock, addDay, zoneFor } from "./test-my-day";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

const DAY = "2026-12-09";
// 15:00 UTC is 7:00 AM in the default zone, America/Los_Angeles (420 minutes), on DAY.
const NOW = new Date("2026-12-09T15:00:00Z");
const names = (rows: { title: string }[]) => rows.map((r) => r.title);

describe("loadMyDay", () => {
  it("gives the viewer's blocks in time order with tasks, locations, with-words and Now", async () => {
    const s = await taskStore("md-day");
    await zoneFor(s.store, s.f.fixtureId, "Women's");
    const quick = await adjustmentIn(s, "published");
    const plain = await addTask(s, { ...assigned(s.worker), title: "Refold", planogramId: s.planogramId, dueDate: "2026-12-12" });
    const adjust = await addTask(s, { ...assigned(s.manager), title: "Swap", planogramId: s.planogramId, adjustmentId: quick });
    const nowhere = await addTask(s, { title: "Sweep" });
    const d = await addDay(s.store, DAY, [420, 450, 480, 540], [{ actor: s.worker, name: "Wes" }, { actor: s.other, name: "Oli" }, { actor: s.manager, name: "Mia", arrivesAt: 540 }]);
    await addBlock(s.store, d, 540, 1, "All hands", null);
    await addBlock(s.store, d, 420, 2, "Denim", ["Wes", "Oli"], [plain, adjust, nowhere]);
    await addBlock(s.store, d, 480, 1, "Not mine", ["Oli"]);
    const view = await loadMyDay(s.store, { id: s.worker.id, name: "Wes Worker" }, DAY, DAY, 430);
    expect(view).toMatchObject({ onDay: true, coworkers: ["Oli"], wholeTeam: true, next: null });
    expect(view.blocks.map((b) => [b.label, b.startsAt, b.endsAt, b.now, b.others])).toEqual([["Denim", 420, 480, true, ["Oli"]], ["All hands", 540, 570, false, []]]);
    expect(view.blocks[0].tasks.map((t) => [t.task.title, t.location?.words ?? null])).toEqual([
      ["Refold", "Front table 1 · Women's"], ["Swap", "Quick Adjust · Front table 1 · Women's"], ["Sweep", null],
    ]);
    expect(view.blocks[0].tasks[0].location?.href).toBe(`/planograms/${s.f.fixtureId}`);
  });

  it("leaves a whole-team block before the viewer arrives", async () => {
    const s = await taskStore("md-arrive");
    const d = await addDay(s.store, DAY, [420, 540], [{ actor: s.worker, name: "Wes", arrivesAt: 480 }]);
    await addBlock(s.store, d, 420, 1, "Early", null);
    await addBlock(s.store, d, 540, 1, "Later", null);
    const view = await loadMyDay(s.store, { id: s.worker.id, name: "Wes" }, DAY, DAY);
    expect(view.blocks.map((b) => b.label)).toEqual(["Later"]);
    expect(view.arrivesAt).toBe(480);
  });

  it("points a day the viewer isn't on at the next VM day within 14 days, and at none beyond", async () => {
    const s = await taskStore("md-next");
    const viewer = { id: s.worker.id, name: "Wes" };
    const empty = await addDay(s.store, DAY, [420], [{ actor: s.other, name: "Oli" }]);
    await addBlock(s.store, empty, 420, 1, "Solo", ["Oli"]);
    const skipped = await addDay(s.store, "2026-12-10", [420], [{ actor: s.other, name: "Oli" }]);
    await addBlock(s.store, skipped, 420, 1, "Solo", ["Oli"]);
    const later = await addDay(s.store, "2026-12-11", [450], [{ actor: s.worker, name: "Wes" }]);
    await addBlock(s.store, later, 450, 1, "Set", ["Wes"]);
    expect(await loadMyDay(s.store, viewer, DAY, DAY)).toMatchObject({ onDay: false, blocks: [], next: { day: "2026-12-11", startsAt: 450 } });
    const far = await addDay(s.store, "2026-12-31", [420], [{ actor: s.worker, name: "Wes" }]);
    await addBlock(s.store, far, 420, 1, "Far", ["Wes"]);
    expect((await loadMyDay(s.store, viewer, "2026-12-10", DAY)).next?.day).toBe("2026-12-11");
    expect((await loadMyDay(s.store, viewer, "2026-12-16", DAY)).next).toBeNull();
    expect((await loadMyDay(s.store, viewer, "2026-12-17", DAY)).next).toMatchObject({ day: "2026-12-31", startsAt: 420 });
  });

  it("lists the viewer's open tasks no block today or later holds, never past-only blocks as scheduled", async () => {
    const s = await taskStore("md-unsched");
    const other = await taskStore("md-unsched-other");
    const ids = {
      today: await addTask(s, { ...assigned(s.worker), title: "On today" }),
      future: await addTask(s, { ...assigned(s.worker), title: "On future" }),
      theirs: await addTask(s, { ...assigned(s.worker), title: "On someone else's block" }),
      past: await addTask(s, { ...assigned(s.worker), title: "Only past", dueDate: "2026-12-01" }),
      free: await addTask(s, { ...assigned(s.worker), title: "Free", dueDate: "2026-12-20" }),
    };
    await addTask(s, { ...assigned(s.worker), title: "Done", state: "complete", completedAt: new Date(), completedByName: "Wes" });
    await addTask(s, { ...assigned(s.other), title: "Not mine" });
    await addTask(other, { ...assigned(s.worker), title: "Other store" });
    const mk = async (day: string, who: string, task: string, actor = s.worker) => {
      const d = await addDay(s.store, day, [420], [{ actor, name: who }]);
      await addBlock(s.store, d, 420, 1, "B", [who], [task]);
    };
    await mk(DAY, "Wes", ids.today);
    await mk("2026-12-15", "Wes", ids.future);
    await mk("2026-12-16", "Oli", ids.theirs, s.other);
    await mk("2026-12-02", "Wes", ids.past);
    const view = await loadMyDay(s.store, { id: s.worker.id, name: "Wes" }, DAY, DAY);
    expect(names(view.unscheduled.map((t) => ({ title: t.title })))).toEqual(["Only past", "Free"]);
    // Independent of the day shown.
    expect((await loadMyDay(s.store, { id: s.worker.id, name: "Wes" }, "2026-12-20", DAY)).unscheduled).toHaveLength(2);
  });

  it("reads a task whose assignee left the store as unassigned", async () => {
    const s = await taskStore("md-left");
    const t = await addTask(s, { ...assigned(s.other), title: "Orphan" });
    const d = await addDay(s.store, DAY, [420], [{ actor: s.worker, name: "Wes" }]);
    await addBlock(s.store, d, 420, 1, "B", ["Wes"], [t]);
    await db.delete(member).where(eq(member.userId, s.other.id));
    const view = await loadMyDay(s.store, { id: s.worker.id, name: "Wes" }, DAY, DAY);
    expect(view.blocks[0].tasks[0].task).toMatchObject({ title: "Orphan", leftStore: true });
  });
});

describe("myDayHub", () => {
  it("is empty for a viewer not on today's schedule", async () => {
    const s = await taskStore("hub-off");
    await addTask(s, { ...assigned(s.worker), title: "Free" });
    const hub = await myDayHub({ activeStoreId: s.store, user: { id: s.worker.id, name: "Wes", email: "w@x.test" } }, NOW);
    expect(hub).toMatchObject({ today: DAY, window: "none", blocks: [], unscheduled: 1 });
  });

  it("reads the window, Now and open task counts", async () => {
    const s = await taskStore("hub-on");
    const open = await addTask(s, { title: "Open" });
    const done = await addTask(s, { title: "Done", state: "complete", completedAt: new Date(), completedByName: "x" });
    const d = await addDay(s.store, DAY, [420, 540, 600], [{ actor: s.worker, name: "Wes" }, { actor: s.other, name: "Oli" }]);
    await addBlock(s.store, d, 420, 2, "Denim", ["Wes", "Oli"], [open, done]);
    await addBlock(s.store, d, 600, 1, "Late", ["Wes"]);
    const me = { activeStoreId: s.store, user: { id: s.worker.id, name: "Wes", email: "w@x.test" } };
    const hub = await myDayHub(me, NOW);
    expect(hub.window).toBe("during");
    expect(hub.blocks.map((b) => [b.label, b.openTasks, b.now, b.others])).toEqual([["Denim", 1, true, ["Oli"]], ["Late", 0, false, []]]);
    expect((await myDayHub(me, new Date("2026-12-09T14:00:00Z"))).window).toBe("before");
    expect((await myDayHub(me, new Date("2026-12-09T20:00:00Z"))).window).toBe("after");
  });
});
