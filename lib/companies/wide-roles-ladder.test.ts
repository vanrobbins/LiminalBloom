import fc from "fast-check";
import { describe, expect, it } from "vitest";

import { BUILTIN_ROLES } from "@/lib/access/roles";

import {
  companyLadder,
  companyMove,
  companyRankBelow,
  renumberWithin,
  type LadderEntry,
  type LadderRef,
} from "./wide-roles-ladder";

const NEW = "(new)";
const def = (id: string, rank: number) => ({ id, name: `Role ${id}`, rank });
const company = (id: string, rank: number): LadderEntry => ({ kind: "company", id, name: `Role ${id}`, rank });
const builtin = (key: string): LadderRef => ({ kind: "builtin", key: key as never });
const ranksOf = (ladder: readonly LadderEntry[]) => ladder.map((e) => [e.kind === "builtin" ? e.key : e.id, e.rank]);
const DEFAULTS = BUILTIN_ROLES.map((r) => [r.key, r.rank]);

describe("companyLadder", () => {
  it("is the five built-ins at their default ranks when there are no company-wide roles", () => {
    const ladder = companyLadder([]);
    expect(ranksOf(ladder)).toEqual([["store_manager", 100], ["assistant_manager", 200], ["vm_manager", 300], ["vm_worker", 400], ["sales_associate", 500]]);
    expect(ladder.map((e) => e.kind)).toEqual(Array(5).fill("builtin"));
    expect(ladder[0]).toEqual({ kind: "builtin", key: "store_manager", name: "Store Manager", rank: 100 });
  });

  it("puts company-wide roles in rank order among the built-ins, tagged by kind", () => {
    const ladder = companyLadder([def("c2", 650), def("c1", 450), def("c3", 150)]);
    expect(ranksOf(ladder)).toEqual([["store_manager", 100], ["c3", 150], ["assistant_manager", 200], ["vm_manager", 300], ["vm_worker", 400], ["c1", 450], ["sales_associate", 500], ["c2", 650]]);
    expect(ladder[1]).toEqual({ kind: "company", id: "c3", name: "Role c3", rank: 150 });
  });

  it("does not change the input", () => {
    const defs = [def("b", 450), def("a", 150)];
    companyLadder(defs);
    expect(defs.map((d) => d.id)).toEqual(["b", "a"]);
  });
});

describe("renumberWithin", () => {
  it("spreads the roles between two built-ins evenly and leaves every built-in where it was", () => {
    const ladder = companyLadder([def("a", 201), def("b", 202), def("c", 203)]);
    const out = renumberWithin(ladder, "b")!;
    expect(ranksOf(out)).toEqual([["store_manager", 100], ["assistant_manager", 200], ["a", 225], ["b", 250], ["c", 275], ["vm_manager", 300], ["vm_worker", 400], ["sales_associate", 500]]);
  });

  it("never moves a built-in, even when the gap does not divide evenly", () => {
    const ladder = companyLadder([def("a", 201), def("b", 202), def("far", 455), def("tail", 777)]);
    for (const id of ["a", "far", "tail"]) {
      const out = renumberWithin(ladder, id)!;
      expect(out.filter((e) => e.kind === "builtin")).toEqual(ladder.filter((e) => e.kind === "builtin"));
      expect(out.map((e) => e.kind)).toEqual(ladder.map((e) => e.kind));
    }
  });

  it("leaves the company-wide roles in every other gap alone", () => {
    const ladder = companyLadder([def("a", 201), def("b", 202), def("far", 455), def("tail", 777)]);
    const out = renumberWithin(ladder, "a")!;
    expect(ranksOf(out).filter(([k]) => k === "far" || k === "tail")).toEqual([["far", 455], ["tail", 777]]);
    expect(ranksOf(out).filter(([k]) => k === "a" || k === "b")).toEqual([["a", 233], ["b", 266]]);
  });

  it("fits 99 roles in one gap, a rank apart, and refuses a hundredth", () => {
    const run = (n: number) => {
      const ladder = companyLadder(Array.from({ length: n }, (_, i) => def(`r${i}`, 201 + i)));
      return [...ladder.slice(0, 2), company(NEW, 200), ...ladder.slice(2)];
    };
    const fits = renumberWithin(run(98), NEW)!;
    expect(fits.filter((e) => e.kind === "company").map((e) => e.rank)).toEqual(Array.from({ length: 99 }, (_, i) => 201 + i));
    expect(renumberWithin(run(99), NEW)).toBeNull();
  });

  it("steps by a full rank step below the last built-in", () => {
    const out = renumberWithin(companyLadder([def("a", 501), def("b", 502)]), "a")!;
    expect(ranksOf(out).slice(5)).toEqual([["a", 600], ["b", 700]]);
  });

  it("returns null for an id that is not on the ladder", () => {
    expect(renumberWithin(companyLadder([]), "nope")).toBeNull();
  });
});

describe("companyRankBelow", () => {
  it("takes the middle of the gap below a built-in, or a full step below the last one", () => {
    expect(companyRankBelow(companyLadder([]), builtin("vm_worker"))).toEqual({ status: "placed", rank: 450, ranks: [] });
    expect(companyRankBelow(companyLadder([]), builtin("sales_associate"))).toEqual({ status: "placed", rank: 600, ranks: [] });
  });

  it("goes between a company-wide anchor and the next role", () => {
    const ladder = companyLadder([def("c1", 450)]);
    expect(companyRankBelow(ladder, { kind: "company", id: "c1" })).toEqual({ status: "placed", rank: 475, ranks: [] });
    expect(companyRankBelow(ladder, builtin("vm_worker"))).toEqual({ status: "placed", rank: 425, ranks: [] });
  });

  it("renumbers only the roles in that built-in gap when the gap below the anchor is full", () => {
    const ladder = companyLadder([def("c1", 401), def("other", 150)]);
    expect(companyRankBelow(ladder, builtin("vm_worker"))).toEqual({ status: "placed", rank: 433, ranks: [{ id: "c1", rank: 466 }] });
  });

  it("is full when the gap cannot hold another role, and gone for an unknown anchor", () => {
    const crowded = companyLadder(Array.from({ length: 99 }, (_, i) => def(`r${i}`, 201 + i)));
    expect(companyRankBelow(crowded, builtin("assistant_manager"))).toEqual({ status: "full" });
    expect(companyRankBelow(crowded, { kind: "company", id: "nope" })).toEqual({ status: "gone" });
  });

  it("keeps the built-ins fixed and the ladder strictly ordered through many adds", () => {
    fc.assert(
      fc.property(fc.array(fc.nat(), { maxLength: 40 }), (picks) => {
        let defs = [] as { id: string; name: string; rank: number }[];
        picks.forEach((pick, n) => {
          const ladder = companyLadder(defs);
          const anchor = ladder[pick % ladder.length];
          const at = anchor.kind === "builtin" ? builtin(anchor.key) : ({ kind: "company", id: anchor.id } as const);
          const out = companyRankBelow(ladder, at);
          if (out.status !== "placed") return;
          const moved = new Map(out.ranks.map((r) => [r.id, r.rank]));
          defs = [...defs.map((d) => ({ ...d, rank: moved.get(d.id) ?? d.rank })), def(`n${n}`, out.rank)];
          const after = companyLadder(defs);
          // Directly below the anchor, and nothing else on the ladder reorders.
          const i = after.findIndex((e) => e.kind === "company" && e.id === `n${n}`);
          expect(after[i - 1]).toMatchObject(at.kind === "builtin" ? { key: at.key } : { id: at.id });
          expect(after.filter((e) => e.kind === "builtin").map((e) => [e.kind === "builtin" && e.key, e.rank])).toEqual(DEFAULTS);
          expect(new Set(after.map((e) => e.rank)).size).toBe(after.length);
          expect(after.every((e, k) => k === 0 || e.rank > after[k - 1].rank)).toBe(true);
        });
      }),
    );
  });
});

describe("companyMove", () => {
  it("swaps ranks with a company-wide neighbour", () => {
    const ladder = companyLadder([def("a", 450), def("b", 475)]);
    expect(companyMove(ladder, "b", "up")).toEqual({ status: "moved", rank: 450, ranks: [{ id: "a", rank: 475 }], neighbour: { kind: "company", id: "a" } });
    expect(companyMove(ladder, "a", "down")).toEqual({ status: "moved", rank: 475, ranks: [{ id: "b", rank: 450 }], neighbour: { kind: "company", id: "b" } });
  });

  it("moves directly above a built-in neighbour, between it and the role above it", () => {
    expect(companyMove(companyLadder([def("c", 450)]), "c", "up")).toEqual({ status: "moved", rank: 350, ranks: [], neighbour: builtin("vm_worker") });
  });

  it("moves directly below a built-in neighbour, and a full step past the last one", () => {
    expect(companyMove(companyLadder([def("c", 450)]), "c", "down")).toEqual({ status: "moved", rank: 600, ranks: [], neighbour: builtin("sales_associate") });
    expect(companyMove(companyLadder([def("c", 350)]), "c", "down")).toEqual({ status: "moved", rank: 450, ranks: [], neighbour: builtin("vm_worker") });
  });

  it("renumbers only that built-in gap when the place above a built-in is full", () => {
    const ladder = companyLadder([def("c2", 399), def("c1", 450)]);
    expect(companyMove(ladder, "c1", "up")).toEqual({ status: "moved", rank: 366, ranks: [{ id: "c2", rank: 333 }], neighbour: builtin("vm_worker") });
  });

  it("is never offered above Store Manager, and never past either end", () => {
    expect(companyMove(companyLadder([def("c", 150)]), "c", "up")).toEqual({ status: "top" });
    expect(companyMove(companyLadder([def("c", 600)]), "c", "down")).toEqual({ status: "bottom" });
    expect(companyMove(companyLadder([]), "nope", "up")).toEqual({ status: "gone" });
  });

  it("leaves the moved role below Store Manager wherever it goes", () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom("up", "down"), { maxLength: 30 }), (steps) => {
        let defs = [def("c1", 150), def("c2", 250), def("c3", 450)];
        for (const dir of steps) {
          const out = companyMove(companyLadder(defs), "c2", dir);
          if (out.status !== "moved") continue;
          expect(out.rank).toBeGreaterThan(100);
          const moved = new Map(out.ranks.map((r) => [r.id, r.rank]));
          defs = defs.map((d) => ({ ...d, rank: d.id === "c2" ? out.rank : (moved.get(d.id) ?? d.rank) }));
          const after = companyLadder(defs);
          expect(new Set(after.map((e) => e.rank)).size).toBe(after.length);
        }
      }),
    );
  });
});
