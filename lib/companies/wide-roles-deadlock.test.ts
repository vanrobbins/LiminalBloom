// Two writes that lock the same rows in different orders can make Postgres kill one (40P01): the person sees
// "stale" (reload and retry), not a crash. Both write runners map it.

import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { db } from "@/db";
import { runRoleWrite } from "@/lib/access/roles-write";

import { runWideWrite } from "./wide-roles-sql";

afterEach(() => vi.restoreAllMocks());

const deadlock = () => Object.assign(new Error("deadlock detected"), { code: "40P01" });

describe("a deadlock", () => {
  it("is stale in a company-wide write, whether the error or its cause carries the code", async () => {
    vi.spyOn(db, "execute").mockRejectedValueOnce(deadlock()).mockRejectedValueOnce(new Error("Failed query", { cause: deadlock() }));
    expect(await runWideWrite(sql`select 1`)).toEqual({ status: "stale" });
    expect(await runWideWrite(sql`select 1`)).toEqual({ status: "stale" });
  });

  it("is stale in a store role write", async () => {
    vi.spyOn(db, "execute").mockRejectedValueOnce(deadlock());
    expect(await runRoleWrite(sql`select 1`)).toEqual({ status: "stale" });
  });

  it("leaves any other error thrown", async () => {
    vi.spyOn(db, "execute").mockRejectedValueOnce(new Error("boom"));
    await expect(runWideWrite(sql`select 1`)).rejects.toThrow("boom");
  });
});
