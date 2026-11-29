// A store that does not exist yet (spec 0.7.1d): every later store starts as the built-ins plus a copy of each
// company-wide role at its company rank, so a write that would break nesting there is refused even when no store
// exists to show it (a company whose owner works through a standalone store).

import { randomUUID } from "node:crypto";

import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { organization } from "@/db/auth-schema";
import { companyWideRoles } from "@/db/schema";
import { nestingProblem } from "@/lib/access/nesting";
import { BUILTIN_ROLES } from "@/lib/access/roles";
import { cleanSwitches, type Switch } from "@/lib/access/switches";
import { auth } from "@/lib/auth";

import { addCompanyStore } from "./store-add";
import { definitionsOf, makeWideCompany, storeRoles, teardownWide } from "./test-wide-roles";
import { addWideRole } from "./wide-roles-add";
import { moveWideRole } from "./wide-roles-move";
import { saveWideSwitches } from "./wide-roles-permissions";

const madeStores: string[] = [];
afterAll(async () => {
  if (madeStores.length) await db.delete(organization).where(inArray(organization.id, madeStores));
  await teardownWide();
});

const VM_WORKER: Switch[] = ["view", "products.stock", "products.sale", "planograms.draft"];
const WITH_ROLES: Switch[] = [...VM_WORKER, "roles.manage"];
const AM = { kind: "builtin", key: "assistant_manager" } as const;
const VMM = { kind: "builtin", key: "vm_manager" } as const;
const VMW = { kind: "builtin", key: "vm_worker" } as const;
const NESTING = { status: "nesting", store: null, problem: { switch: "roles.manage", direction: "on" } };

describe("a store added later", { timeout: 60_000 }, () => {
  it("refuses an add that breaks nesting in a new store, in a company with no store", async () => {
    const c = await makeWideCompany("wf-add", 0);
    expect(await addWideRole(c.company.id, c.owner, { name: "Educator", below: VMM, switches: WITH_ROLES })).toMatchObject(NESTING);
    expect(await definitionsOf(c.company.id)).toEqual([]);
  });

  it("checks the order the add saves when it renumbers the company scale", async () => {
    const c = await makeWideCompany("wf-renum", 0);
    // A sits at 401, right under VM Worker (400), holding less: the new role has to go between, so A is renumbered below it.
    await db.insert(companyWideRoles).values({ companyId: c.company.id, name: "Assistant VM", rank: 401, switches: VM_WORKER.filter((s) => s !== "planograms.draft") });
    expect(await addWideRole(c.company.id, c.owner, { name: "Educator", below: VMW, switches: VM_WORKER })).toMatchObject({ status: "added" });
    expect((await definitionsOf(c.company.id)).map((d) => d.name)).toEqual(["Educator", "Assistant VM"]);
  });

  it("refuses a permission save that breaks it", async () => {
    const c = await makeWideCompany("wf-perm", 0);
    await addWideRole(c.company.id, c.owner, { name: "Educator", below: VMM, switches: VM_WORKER });
    const [def] = await definitionsOf(c.company.id);
    expect(await saveWideSwitches(c.company.id, c.owner, [{ roleId: def.id, version: def.version, switches: WITH_ROLES }])).toMatchObject(NESTING);
    expect((await definitionsOf(c.company.id))[0].switches).toEqual(VM_WORKER);
  });

  it("refuses the move that strands roles.manage below a role without it, and a store added afterwards nests", async () => {
    const c = await makeWideCompany("wf-move", 0);
    expect(await addWideRole(c.company.id, c.owner, { name: "Educator", below: AM, switches: [...BUILTIN_ROLES[1].switches] })).toMatchObject({ status: "added" });
    const [def] = await definitionsOf(c.company.id);
    expect(await moveWideRole(c.company.id, c.owner, def.id, "down", VMM)).toMatchObject(NESTING);
    expect((await definitionsOf(c.company.id))[0].rank).toBe(def.rank);

    const create = async (name: string, slug: string) => {
      const s = await auth.api.createOrganization({ body: { name, slug: `${slug}-${randomUUID().slice(0, 6)}`, userId: c.owner.userId, keepCurrentActiveOrganization: true } });
      if (s) madeStores.push(s.id);
      return s;
    };
    const out = await addCompanyStore({ name: "Later Store", timezone: "America/Chicago", regionId: null }, { ...c.owner, companyId: c.company.id }, create);
    if (out.status !== "added") throw new Error(out.status);
    const roles = await storeRoles(out.storeId);
    expect(roles.some((r) => r.name === "Educator")).toBe(true);
    expect(nestingProblem(roles.map((r) => ({ id: r.id, name: r.name, rank: r.rank, switches: cleanSwitches(r.switches) })))).toBeNull();
  });
});
