// Company-wide writes racing each other and a store's own role write, against the dev database (spec 0.7.1d 4.1:
// one lock order, company row then roles by store). Each pair runs together several times from fresh reads: both
// finish, or one is `stale`. Never a deadlock (a thrown error), never a half-written company.

import { afterAll, describe, expect, it } from "vitest";

import { actorIn } from "@/lib/access/people-test";
import { createRole } from "@/lib/access/roles-structure";
import type { Switch } from "@/lib/access/switches";

import { definitionsOf, expectCopiesMatch, makeWideCompany, teardownWide } from "./test-wide-roles";
import { addWideRole } from "./wide-roles-add";
import { deleteWideRole } from "./wide-roles-delete";
import { moveWideRole } from "./wide-roles-move";

afterAll(teardownWide);

const ROUNDS = 4;
const VM_WORKER: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];
const VMW = { kind: "builtin", key: "vm_worker" } as const;
const educator = { name: "Educator", below: VMW, switches: VM_WORKER };

/** Every promise settled as fulfilled (a deadlock or any thrown error fails here) with a status the pair allows. */
async function together(runs: Promise<{ status: string }>[], allowed: string[][]) {
  const settled = await Promise.allSettled(runs);
  settled.forEach((s) => expect(s.status).toBe("fulfilled"));
  const statuses = settled.map((s) => (s as PromiseFulfilledResult<{ status: string }>).value.status);
  statuses.forEach((status, i) => expect(allowed[i]).toContain(status));
  // At most one is stale: the other went through first.
  expect(statuses.filter((s) => s === "stale").length).toBeLessThanOrEqual(1);
  return statuses;
}

async function setup(label: string, round: number) {
  const c = await makeWideCompany(`${label}${round}`, 2);
  await addWideRole(c.company.id, c.owner, educator);
  const [def] = await definitionsOf(c.company.id);
  return { ...c, def };
}

describe("company-wide writes racing", { timeout: 120_000 }, () => {
  it("a move and a store's own role add in one of its stores", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const c = await setup("wr-store", i);
      const manager = await actorIn({ store: c.stores[0].id, roles: c.stores[0].roles }, "assistant_manager");
      await together(
        [
          moveWideRole(c.company.id, c.owner, c.def.id, "up", VMW),
          createRole(c.stores[0].id, manager, { name: `Added ${i}`, belowId: c.stores[0].roles.vm_worker, switches: VM_WORKER }),
        ],
        [["moved", "stale"], ["created", "stale"]],
      );
      await expectCopiesMatch(c.company.id, c.stores);
    }
  });

  it("a delete and a store's own role add in one of its stores", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const c = await setup("wr-del", i);
      const manager = await actorIn({ store: c.stores[1].id, roles: c.stores[1].roles }, "assistant_manager");
      await together(
        [
          deleteWideRole(c.company.id, c.owner, c.def.id, null, 0),
          createRole(c.stores[1].id, manager, { name: `Added ${i}`, belowId: c.stores[1].roles.vm_worker, switches: VM_WORKER }),
        ],
        [["deleted", "stale"], ["created", "stale"]],
      );
      await expectCopiesMatch(c.company.id, c.stores);
    }
  });

  it("two company-wide writes: a move and an add, a move and a delete", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      const c = await setup("wr-pair", i);
      await together(
        [moveWideRole(c.company.id, c.owner, c.def.id, "up", VMW), addWideRole(c.company.id, c.admin, { name: `Trainer ${i}`, below: { kind: "builtin", key: "sales_associate" }, switches: ["view"] })],
        [["moved", "stale"], ["added", "stale"]],
      );
      await expectCopiesMatch(c.company.id, c.stores);
      const other = await setup("wr-pair2", i);
      await together(
        [moveWideRole(other.company.id, other.owner, other.def.id, "up", VMW), deleteWideRole(other.company.id, other.admin, other.def.id, null, 0)],
        [["moved", "stale", "gone"], ["deleted", "stale"]],
      );
      await expectCopiesMatch(other.company.id, other.stores);
    }
  });
});
