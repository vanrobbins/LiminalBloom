// /admin/stores (spec 0.7.1 7.3): every store, with its people, Store Managers and whether it is paused.
// `?q=` narrows by name; the list pages 50 at a time (`?page=`).

import { Search } from "lucide-react";

import { Pager } from "@/components/admin/pager";
import { StoreList } from "@/components/admin/store-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requirePlatformAdmin } from "@/lib/admin/guard";
import { listStores } from "@/lib/admin/reads";
import { storePage, storeQuery } from "@/lib/admin/store-search";
import { stuckStoreLeftovers } from "@/lib/stores/sweep";

export const dynamic = "force-dynamic";

export default async function AdminStoresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePlatformAdmin();
  const raw = await searchParams;
  const q = storeQuery(raw);
  const [{ stores, page, pages }, stuck] = await Promise.all([listStores(q, storePage(raw)), stuckStoreLeftovers()]);
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-ink md:text-3xl">Stores</h1>
      <form action="/admin/stores" method="get" className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <Input label="Search by name" type="search" name="q" defaultValue={q} maxLength={100} autoComplete="off" enterKeyHint="search" className="sm:max-w-sm sm:flex-1" />
        <Button type="submit" className="self-start sm:self-end">
          <Search aria-hidden="true" strokeWidth={1.75} className="size-4" />
          Search
        </Button>
      </form>
      {stuck > 0 ? <p className="text-sm text-ink-muted">{stuck} deleted {stuck === 1 ? "store still has" : "stores still have"} leftovers (files or live drafts that did not clean up after 10 tries). Once the cause is fixed (Blob or the realtime Worker), run npm run stores:sweep:prod -- --stuck (stores:sweep on dev) to try them again.</p> : null}
      {stores.length === 0 && q ? <p className="text-ink-muted">No store has that name.</p> : <StoreList stores={stores} />}
      <Pager base="/admin/stores" q={q} page={page} pages={pages} />
    </>
  );
}
