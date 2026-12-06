// Deleting an account (0.8.10.5) relies on every foreign key to "user" clearing or cascading. A new RESTRICT or
// NO ACTION key would make Delete account fail for everyone who has one. The one known blocker is companies.owner_user_id,
// which Delete account refuses by words before it tries.

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "@/db";

const ALLOWED_BLOCKING = ["companies.owner_user_id"];

describe("foreign keys to user", () => {
  it("all cascade or set null, except the allow-list", async () => {
    const rows = (
      await db.execute(sql`
        select c.conrelid::regclass::text as tbl, a.attname as col, c.confdeltype as del
        from pg_constraint c
        join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
        where c.contype = 'f' and c.confrelid = '"user"'::regclass`)
    ).rows as { tbl: string; col: string; del: string }[];
    expect(rows.length).toBeGreaterThan(10);
    // c = cascade, n = set null; a = no action, r = restrict, d = set default
    const blocking = rows.filter((r) => r.del !== "c" && r.del !== "n").map((r) => `${r.tbl.replace(/"/g, "")}.${r.col}`);
    expect(blocking.sort()).toEqual(ALLOWED_BLOCKING);
  });
});
