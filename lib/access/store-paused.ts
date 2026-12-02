// True (a SQL boolean) when the store is paused by Liminal Bloom: a store suspension, or its company suspended.
// One text, read by invitations and by public share links, so they can never disagree about what paused means.

import { sql, type AnyColumn, type SQL } from "drizzle-orm";

import { storeSuspensions } from "@/db/schema";

/** `storeId` is a SQL expression (a column) naming the store. */
export const storePaused = (storeId: SQL | AnyColumn): SQL<boolean> =>
  sql<boolean>`(exists (select 1 from ${storeSuspensions} where ${storeSuspensions.storeId} = ${storeId})
        or exists (select 1 from store_profiles sp join companies pc on pc.id = sp.company_id where sp.store_id = ${storeId} and pc.suspended_at is not null))`;
