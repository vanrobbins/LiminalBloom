// The rules a day must keep (spec §5.6). Pure: the browser refuses an edit that adds an issue, the server
// refuses a save that has any.

import { covers, blockExtent, blockPeople } from "./grid";
import {
  DAY_MINUTES, MAX_BLOCK_PEOPLE, MAX_BLOCKS, MAX_LABEL, MAX_NAME, MAX_NOTE, MAX_PEOPLE, MAX_ROLE, MAX_SLOTS,
  MAX_TASKS_PER_BLOCK,
} from "./limits";
import type { Day, Issue } from "./model";
import { formatMinutes, isStep } from "./time";

export function validate(day: Day): Issue[] {
  const issues: Issue[] = [];
  const add = (code: string, message: string, extra: Partial<Issue> = {}) => issues.push({ code, message, ...extra });

  // Times.
  if (day.slots.length > MAX_SLOTS) add("too_many_slots", `A day holds up to ${MAX_SLOTS} times.`);
  const byStart = [...day.slots].sort((a, b) => a.startsAt - b.startsAt);
  for (const [i, slot] of byStart.entries()) {
    if (!isStep(slot.startsAt) || !isStep(slot.endsAt)) add("step", "Use 5-minute steps.", { slotId: slot.id });
    else if (slot.startsAt >= slot.endsAt || slot.startsAt < 0 || slot.endsAt > DAY_MINUTES) add("slot_order", "A time ends after it starts.", { slotId: slot.id });
    const next = byStart[i + 1];
    if (next && next.startsAt < slot.endsAt) add("slot_overlap", "Times can't overlap.", { slotId: next.id });
  }

  // People.
  if (day.people.length > MAX_PEOPLE) add("too_many_people", `A day holds up to ${MAX_PEOPLE} people.`);
  const members = new Set<string>();
  for (const person of day.people) {
    const name = person.name.trim();
    if (name.length < 1) add("name", "Give the person a name.", { personId: person.id });
    else if (name.length > MAX_NAME) add("name", `Keep the name under ${MAX_NAME} characters.`, { personId: person.id });
    if (person.roleLabel !== null && person.roleLabel.length > MAX_ROLE) add("role", `Keep the role under ${MAX_ROLE} characters.`, { personId: person.id });
    if (person.arrivesAt !== null && (!isStep(person.arrivesAt) || person.arrivesAt >= DAY_MINUTES)) add("step", "Use 5-minute steps.", { personId: person.id });
    if (person.userId) {
      if (members.has(person.userId)) add("duplicate_member", `${person.name} is already on this day.`, { personId: person.id });
      members.add(person.userId);
    }
  }

  // Blocks.
  if (day.blocks.length > MAX_BLOCKS) add("too_many_blocks", `A day holds up to ${MAX_BLOCKS} blocks.`);
  const peopleIds = new Set(day.people.map((p) => p.id));
  let blockPeopleCount = 0;
  for (const block of day.blocks) {
    const at = { blockId: block.id };
    const label = block.label.trim();
    if (label.length < 1) add("label", "Give the block a label.", at);
    else if (label.length > MAX_LABEL) add("label", `Keep the label under ${MAX_LABEL} characters.`, at);
    if (block.note !== null && block.note.length > MAX_NOTE) add("note", `Keep the note under ${MAX_NOTE} characters.`, at);
    if (!day.slots.some((s) => s.id === block.startSlotId)) add("start", "That time isn't on this day.", at);
    else if (!blockExtent(day, block)) add("extent", "A block can't run past the last time.", at);
    if (block.wholeTeam && block.personIds.length > 0) add("whole_team_people", "A whole-team block has no people of its own.", at);
    if (!block.wholeTeam && block.personIds.length === 0) add("no_people", "Pick who is in the block.", at);
    if (new Set(block.personIds).size !== block.personIds.length) add("duplicate_person", "Someone is in the block twice.", at);
    if (block.personIds.some((id) => !peopleIds.has(id))) add("unknown_person", "That person isn't on this day.", at);
    blockPeopleCount += block.personIds.length;
  }
  if (blockPeopleCount > MAX_BLOCK_PEOPLE) add("too_many_block_people", `A day holds up to ${MAX_BLOCK_PEOPLE} people in blocks.`);

  // Arrival: a person in a named block that starts before they arrive.
  for (const block of day.blocks) {
    const start = day.slots.find((s) => s.id === block.startSlotId);
    if (!start || block.wholeTeam) continue;
    for (const person of blockPeople(day, block)) {
      if (person.arrivesAt !== null && person.arrivesAt > start.startsAt) {
        add("arrival", `${person.name} arrives at ${formatMinutes(person.arrivesAt)}.`, { blockId: block.id, personId: person.id });
      }
    }
  }

  // Double-booking: named blocks, and whole-team blocks over the people arrived by their start.
  const peopleById = new Map(day.people.map((p) => [p.id, p]));
  for (const [personId, list] of covers(day)) {
    const sorted = [...list].sort((a, b) => a.from - b.from);
    for (let i = 0; i < sorted.length; i++) {
      for (let j = i + 1; j < sorted.length && sorted[j].from <= sorted[i].to; j++) {
        if (sorted[i].wholeTeam && sorted[j].wholeTeam) continue; // reported once below
        const time = formatMinutes(day.slots[sorted[j].from].startsAt);
        add("double_booked", `${peopleById.get(personId)?.name ?? "Someone"} is already in a block at ${time}.`, { blockId: sorted[j].blockId, personId });
      }
    }
  }
  const whole = day.blocks.flatMap((b) => (b.wholeTeam ? [{ b, e: blockExtent(day, b) }] : [])).filter((x) => x.e !== null);
  whole.sort((x, y) => (x.e?.from ?? 0) - (y.e?.from ?? 0));
  for (let i = 0; i < whole.length; i++) {
    for (let j = i + 1; j < whole.length && (whole[j].e?.from ?? 0) <= (whole[i].e?.to ?? 0); j++) {
      add("whole_team_overlap", `Everyone is already in a block at ${formatMinutes(day.slots[whole[j].e?.from ?? 0].startsAt)}.`, { blockId: whole[j].b.id });
    }
  }

  // Links.
  const taskCounts = new Map<string, Set<string>>();
  for (const link of day.links) {
    const tasks = taskCounts.get(link.blockId) ?? new Set<string>();
    if (tasks.has(link.taskId)) add("duplicate_link", "That task is already linked.", { blockId: link.blockId });
    tasks.add(link.taskId);
    taskCounts.set(link.blockId, tasks);
    if (!day.blocks.some((b) => b.id === link.blockId)) add("link_block", "That block isn't on this day.", { blockId: link.blockId });
  }
  for (const [blockId, tasks] of taskCounts) {
    if (tasks.size > MAX_TASKS_PER_BLOCK) add("too_many_tasks", `A block holds up to ${MAX_TASKS_PER_BLOCK} tasks.`, { blockId });
  }
  return issues;
}
