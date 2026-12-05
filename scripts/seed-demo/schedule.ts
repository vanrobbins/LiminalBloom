// The demo store's VM week (0.8.2 spec §9): Mon-Fri of the store's current week, four times a day, the demo people plus
// one name only, a whole-team Connect each morning, and two days with a block linked to a demo task. "Count the stockroom
// bins" is left unlinked, so it shows under "Not scheduled yet". Written after the tasks (it links them), as the owner,
// like the rest of the seed. Safe to re-run: the week's days are replaced each time and the colours are kept.
// Like build.ts, import this only after target.ts has chosen the database.

import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/auth-schema";
import { scheduleBlockTasks, tasks } from "@/db/schema";
import { storeTimezone } from "@/lib/store-settings";
import { storeToday } from "@/lib/time/format";
import { DEFAULT_CATEGORIES } from "@liminal-bloom/scheduler/colors";
import { scheduleBlockPeople, scheduleBlocks, scheduleCategories, schedulePeople, scheduleSlots, schedules } from "@liminal-bloom/scheduler/schema";
import { weekDates, weekStartOf } from "@liminal-bloom/scheduler/time";

import { demoMembers } from "./tasks";

const SLOTS = [[420, 450], [450, 540], [540, 660], [660, 720]] as const;
const LINKED = [{ day: 0, task: "Refold the denim wall" }, { day: 1, task: "Wipe down the fitting rooms" }] as const;

/** Replaces Mon-Fri of the store's week with the demo schedule. Returns how many days. */
export async function seedDemoSchedule(storeId: string, ownerEmail: string, now: Date = new Date()): Promise<number> {
  const today = storeToday(await storeTimezone(storeId), now);
  const week = weekDates(weekStartOf(today)).slice(0, 5);
  const people = await demoMembers(storeId);
  const [owner] = await db.select({ id: user.id, name: user.name }).from(user).where(eq(user.email, ownerEmail));
  const lead = people.get("vm_manager") ?? people.get("store_manager") ?? owner ?? { id: null, name: "Demo Lead" };
  const crew = [
    { name: lead.name, userId: lead.id, roleLabel: "Lead", arrivesAt: null },
    ...(["vm_worker", "sales_associate", "assistant_manager"] as const).flatMap((key) => {
      const who = people.get(key);
      return who ? [{ name: who.name, userId: who.id, roleLabel: null, arrivesAt: key === "sales_associate" ? 450 : null }] : [];
    }),
    { name: "Guest Helper", userId: null, roleLabel: "Seasonal", arrivesAt: 540 },
  ];

  await db.insert(scheduleCategories).values(DEFAULT_CATEGORIES.map((c, position) => ({ storeId, ...c, position }))).onConflictDoNothing();
  const colours = new Map((await db.select({ id: scheduleCategories.id, name: scheduleCategories.name }).from(scheduleCategories).where(eq(scheduleCategories.storeId, storeId))).map((c) => [c.name, c.id]));
  const taskIds = new Map((await db.select({ id: tasks.id, title: tasks.title }).from(tasks).where(eq(tasks.storeId, storeId))).map((t) => [t.title, t.id]));

  await db.delete(schedules).where(and(eq(schedules.storeId, storeId), inArray(schedules.day, week)));
  for (const [i, day] of week.entries()) {
    const [{ id: scheduleId }] = await db.insert(schedules).values({ storeId, day, createdByName: lead.name, priorities: i === 0 ? "Front table reset before noon" : null }).returning({ id: schedules.id });
    const slots = SLOTS.map(([startsAt, endsAt]) => ({ id: randomUUID(), storeId, scheduleId, startsAt, endsAt }));
    await db.insert(scheduleSlots).values(slots);
    const folks = crew.map((p, position) => ({ id: randomUUID(), storeId, scheduleId, position, ...p }));
    await db.insert(schedulePeople).values(folks);
    const [boss, worker, associate, helper] = [folks[0], folks[1] ?? folks[0], folks[2] ?? folks[0], folks[folks.length - 1]];
    // Whole-team Connect first; the rest stay clear of it and of anyone's late arrival.
    const blocks = [
      { id: randomUUID(), start: 0, span: 1, label: "Connect", colour: "Connect", wholeTeam: true, who: [] as string[] },
      { id: randomUUID(), start: 1, span: 2, label: "Refold denim wall", colour: "Refold", wholeTeam: false, who: [boss.id, worker.id] },
      { id: randomUUID(), start: 2, span: 1, label: "Window refresh", colour: "Set", wholeTeam: false, who: [associate.id] },
      { id: randomUUID(), start: 3, span: 1, label: "Stockroom bins", colour: "Process", wholeTeam: false, who: [boss.id, helper.id] },
    ];
    await db.insert(scheduleBlocks).values(blocks.map((b) => ({ id: b.id, storeId, scheduleId, startSlotId: slots[b.start].id, span: b.span, label: b.label, categoryId: colours.get(b.colour) ?? null, wholeTeam: b.wholeTeam })));
    const pairs = blocks.flatMap((b) => [...new Set(b.who)].map((personId) => ({ storeId, blockId: b.id, personId })));
    await db.insert(scheduleBlockPeople).values(pairs);
    for (const link of LINKED.filter((l) => l.day === i)) {
      const taskId = taskIds.get(link.task);
      if (taskId) await db.insert(scheduleBlockTasks).values({ storeId, blockId: blocks[1].id, taskId });
    }
  }
  return week.length;
}
