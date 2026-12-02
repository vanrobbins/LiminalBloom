// The member link's ?store= (0.7.6 spec §4.2): when the fixture isn't in the active store, which other store of the
// person's may the page offer to switch to? Pure: the page checks the fixture exists there, in that store's own scope.

export type StoreRef = { id: string; name: string };

/** The requested store when it is another store this person reaches (the list already leaves out paused ones), else null. */
export function switchTarget(stores: readonly StoreRef[], activeStoreId: string, requested: unknown): StoreRef | null {
  if (typeof requested !== "string" || requested === activeStoreId) return null;
  return stores.find((s) => s.id === requested) ?? null;
}
