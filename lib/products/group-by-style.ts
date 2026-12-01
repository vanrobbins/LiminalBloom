// Colorways of one style sit together, the group where its first member ranked (0.7.4 spec §12.3); the rest keep their order.

export function groupByStyle<T extends { styleId?: string }>(list: readonly T[]): T[] {
  const out: T[] = [];
  for (const item of list) {
    if (out.includes(item)) continue;
    out.push(item);
    if (item.styleId) out.push(...list.filter((o) => o !== item && o.styleId === item.styleId));
  }
  return out;
}
