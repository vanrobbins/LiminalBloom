import { describe, expect, it } from "vitest";

import { GLOSSARY } from "@/lib/glossary";

import { completeQuestion, dueText, floorNote, nothingPublished, prefillTitle, STATUS_LABEL, TASK_WORDS } from "./words";

describe("prefillTitle", () => {
  it("names the version when one is published, else says set up", () => {
    expect(prefillTitle("Table 1", 4, false)).toBe("Set Table 1 to Version 4");
    expect(prefillTitle("Table 1", null, false)).toBe("Set up Table 1");
    expect(prefillTitle("Table 1", 4, true)).toBe("Set the Quick Adjust on Table 1");
  });
});

describe("completeQuestion", () => {
  it("names the effect of a linked task and asks plainly for a plain one", () => {
    expect(completeQuestion(null)).toBe("Mark complete?");
    expect(completeQuestion({ name: "Table 1", publishedVersion: 4, quickAdjust: false })).toBe("Mark complete? Table 1 Version 4 will show as set on the floor.");
    expect(completeQuestion({ name: "Table 1", publishedVersion: 4, quickAdjust: true })).toBe("Mark complete? The Quick Adjust on Table 1 will show as set on the floor.");
  });
});

describe("floorNote", () => {
  it("says the version isn't set yet, or when and by whom it was", () => {
    expect(floorNote({ kind: "planogram", published: 4, set: null })).toEqual({ text: "Version 4 isn't set on the floor yet" });
    const at = new Date();
    expect(floorNote({ kind: "planogram", published: 4, set: { at, by: "Sam Lee" } })).toEqual({ text: "Set on the floor", at, by: "Sam Lee" });
    expect(floorNote({ kind: "adjustment", state: "published", set: null })).toBeNull();
    expect(floorNote(null)).toBeNull();
  });
});

describe("words", () => {
  it("uses the spec's wording", () => {
    expect(TASK_WORDS.notInStore).toBe("That person isn't in this store.");
    expect(nothingPublished("Table 1")).toBe("Nothing is published on Table 1 yet, so it can't be set on the floor.");
    expect(STATUS_LABEL.overdue).toBe("Overdue");
  });

  it("labels a due date, overdue on the day after only", () => {
    expect(dueText("2026-12-05", "2026-12-03")).toBe("Due Dec 5");
    expect(dueText("2026-12-03", "2026-12-03")).toBe("Due Dec 3");
    expect(dueText("2026-12-02", "2026-12-03")).toBe("Overdue · Dec 2");
    expect(dueText(null, "2026-12-03")).toBeNull();
  });

  it("never says ticket, issue, todo or assignee", () => {
    const all = [...Object.values(TASK_WORDS), ...Object.values(STATUS_LABEL), GLOSSARY.task.text, GLOSSARY.setOnFloor.text].join(" ");
    expect(all).not.toMatch(/ticket|issue|todo|assignee/i);
  });
});
