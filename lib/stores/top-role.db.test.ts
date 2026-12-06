import { afterAll, describe, expect, it } from "vitest";

import { dropPeople, makePerson, makeStoreWithRoles } from "@/lib/access/test-roles";
import { dropStores } from "@/lib/products/test-stores";

import { holdsTopRole } from "./top-role";

afterAll(async () => {
  await dropStores();
  await dropPeople();
});

describe("holdsTopRole", () => {
  it("is true for the built-in Store Manager only, whatever other roles hold", async () => {
    const { store, roles } = await makeStoreWithRoles("top-role");
    const manager = await makePerson(store, roles.store_manager);
    const assistant = await makePerson(store, roles.assistant_manager);
    const bare = await makePerson(store, null);
    expect(await holdsTopRole(store, manager.userId)).toBe(true);
    expect(await holdsTopRole(store, assistant.userId)).toBe(false);
    expect(await holdsTopRole(store, bare.userId)).toBe(false);
  });

  it("is about this store: a Store Manager elsewhere does not count, and a stranger does not", async () => {
    const a = await makeStoreWithRoles("top-role-a");
    const b = await makeStoreWithRoles("top-role-b");
    const manager = await makePerson(a.store, a.roles.store_manager);
    expect(await holdsTopRole(b.store, manager.userId)).toBe(false);
    expect(await holdsTopRole(a.store, "nobody")).toBe(false);
  });
});
