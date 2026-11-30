// The words for what a catalog removal takes with it (0.7.3 spec §4.1, §4.2). Pure, so the confirms can use them.

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** What a count of places reads as: "2 planograms and 1 location", or "" when there are none. */
function places(planograms: number, locations: number): string {
  const parts = [planograms > 0 ? n(planograms, "planogram") : "", locations > 0 ? n(locations, "location") : ""].filter(Boolean);
  return parts.join(" and ");
}

/** Stop carrying's confirm line: "Removes it from 2 planograms and 1 location in this store." */
export function stopCarryingText(reach: { planograms: number; locations: number }): string {
  const what = places(reach.planograms, reach.locations);
  return what ? `Removes it from ${what} in this store.` : "It isn't placed anywhere in this store, so nothing else changes.";
}

/** Shown beside Stop carrying when an assignment still covers the store. */
export const assignedByText = (company: string) => `Assigned by ${company}. It comes back the next time that group is assigned.`;

/** Force delete's confirm line: "Placed in 3 stores: removes it from 5 planograms and 2 locations." */
export function forceDeleteText(reach: { stores: number; planograms: number; locations: number }): string {
  const what = places(reach.planograms, reach.locations);
  if (reach.stores === 0 || !what) return "It isn't placed in any store.";
  return `Placed in ${n(reach.stores, "store")}: removes it from ${what}.`;
}
