// Which blobs under a deleted store's `stores/<id>/` prefix may go (0.8.10 L9 review, MED 1). A store upgraded into a company hands its
// catalog on, and images uploaded before 0.7.3 still sit under `stores/<id>/products/`, so deleting that company store later must not take
// them from the company catalog: a company store clears only its `overrides/`, and any path a product row still names stays.

/** The listed paths to delete: all of them for a standalone store, only `overrides/` for a company store; never a path in `referenced`. */
export function storeImagesToDelete(storeId: string, inCompany: boolean, listed: readonly string[], referenced: ReadonlySet<string>): string[] {
  const overrides = `stores/${storeId}/overrides/`;
  return listed.filter((path) => !referenced.has(path) && (!inCompany || path.startsWith(overrides)));
}
