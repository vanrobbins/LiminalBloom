// The demo store's stock (0.7.4): two weekly logs, last full week and the one before, written through the same submit
// the upload screen uses, so every number has its movement and the cache equals the ledger. A reseed first removes the
// store's reports (their lines and movements go with them); the catalog replace then takes the rest.

import { eq } from "drizzle-orm";

import type { DemoPlan } from "./build";
import { DEMO_PRODUCTS } from "./catalog";

/** Before the catalog is replaced: reports can't be deleted through a store's role, so this is the owner connection's. */
export async function clearDemoStock(storeId: string): Promise<void> {
  const { db } = await import("@/db");
  const { stockReports } = await import("@/db/schema");
  await db.delete(stockReports).where(eq(stockReports.storeId, storeId));
}

type Line = { productId: string; sizeId: string | null; onHand: number; sold: number };

/** A week's lines: every product, sold out ones at 0 on hand and the rest in stock; the older week differs a little. */
export function demoLogLines(plan: DemoPlan, week: "older" | "newer"): Line[] {
  return plan.products.flatMap((product, i): Line[] => {
    const sold = (i * 3 + (week === "older" ? 5 : 0)) % 9;
    const sizes = plan.sizes.filter((s) => s.productId === product.id);
    if (sizes.length > 0) return sizes.map((s, k) => ({ productId: product.id, sizeId: s.id, onHand: 3 + k + (week === "older" ? 2 : 0), sold: 1 + k }));
    const onHand = DEMO_PRODUCTS[i].status === "sold_out" ? 0 : 4 + ((i * 7) % 19) + (week === "older" ? 3 : 0);
    return [{ productId: product.id, sizeId: null, onHand, sold }];
  });
}

export async function seedDemoStock(storeId: string, ownerEmail: string, plan: DemoPlan): Promise<number> {
  const { db } = await import("@/db");
  const { user } = await import("@/db/auth-schema");
  const { submitStockLog } = await import("@/lib/stock/report");
  const { storeTimezone } = await import("@/lib/store-settings");
  const { addDays, lastFullWeek } = await import("@/lib/stock/week");
  const [owner] = await db.select({ id: user.id, name: user.name }).from(user).where(eq(user.email, ownerEmail));
  if (!owner) throw new Error(`No account ${ownerEmail} to send the demo logs as.`);
  const newer = lastFullWeek(await storeTimezone(storeId));
  const logs = [
    { week: addDays(newer, -7), lines: demoLogLines(plan, "older") },
    { week: newer, lines: demoLogLines(plan, "newer") },
  ];
  for (const { week, lines } of logs) {
    const out = await submitStockLog(storeId, { userId: owner.id, name: owner.name }, {
      week,
      fileName: "weekly-stock.csv",
      columns: { product: "Style Number", onHand: "On Hand", sold: "Units Sold" },
      skipped: 0,
      lines,
    });
    if (out.status !== "saved") throw new Error(`The demo log for ${week} was refused: ${out.message}`);
  }
  return logs.length;
}

