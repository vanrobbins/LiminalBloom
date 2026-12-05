import { describe, expect, it } from "vitest";

import { begin, conflictNotice, conflicted, createQueue, failed, hasPending, succeeded } from "./save-queue";
import { sampleDay } from "./testing";

const edited = (n: number) => ({ ...sampleDay(), priorities: `p${n}` });

describe("save queue", () => {
  it("has nothing to send when nothing changed", () => {
    const q = createQueue(sampleDay());
    expect(hasPending(q, sampleDay())).toBe(false);
    expect(begin(q, sampleDay())).toBeNull();
  });
  it("keeps one request in flight and batches later edits into the next", () => {
    const first = begin(createQueue(sampleDay()), edited(1))!;
    expect(first.request.priorities).toBe("p1");
    expect(begin(first.queue, edited(2))).toBeNull();
    expect(hasPending(first.queue, edited(1))).toBe(true);
    const done = succeeded(first.queue, 2);
    expect(done.confirmed.version).toBe(2);
    expect(hasPending(done, edited(1))).toBe(false);
    const next = begin(done, edited(3))!;
    expect(next.request.priorities).toBe("p3");
  });
  it("backs off 1 s doubling to 30 s and goes again with the same edits", () => {
    let q = begin(createQueue(sampleDay()), edited(1))!.queue;
    const waits: number[] = [];
    for (let i = 0; i < 7; i++) {
      const f = failed(q);
      waits.push(f.retryInMs);
      q = f.queue;
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    expect(begin(q, edited(1))).not.toBeNull();
    const ok = succeeded(begin(q, edited(1))!.queue, 5);
    expect(ok.attempt).toBe(0);
  });
  it("resets to the server's day on a conflict and counts the dropped changes", () => {
    const server = { ...sampleDay(), version: 7 };
    const present = { ...sampleDay(), priorities: "x", people: sampleDay().people.slice(1) };
    const sent = begin(createQueue(sampleDay()), present)!.queue;
    const r = conflicted(sent, present, server);
    expect(r.dropped).toBe(2);
    expect(r.queue).toEqual(createQueue(server));
    expect(conflictNotice(2)).toBe("Someone else changed this day. It has been reloaded; your last 2 changes weren't saved.");
    expect(conflictNotice(1)).toBe("Someone else changed this day. It has been reloaded; your last change wasn't saved.");
    expect(conflictNotice(0)).toBe("Someone else changed this day. It has been reloaded.");
  });
});
