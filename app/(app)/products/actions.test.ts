import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { products } from "@/db/schema";
import { dropStores, makeStore, seedStoreFixtures } from "@/lib/products/test-stores";
import { EVERYTHING, guardFor, memberWith } from "@/lib/access/test-guard";
import * as currentMember from "@/lib/current-member";

import { saveProduct } from "./actions";

vi.mock("@/lib/current-member");

afterAll(dropStores);

describe("server actions", () => {
  let storeId: string;

  beforeEach(async () => {
    storeId = await makeStore(`actions-${randomUUID()}`);
    // Everything allowed: these tests are about what the actions do; the switch rules are in edit-actions.access.test.ts.
    vi.mocked(currentMember.requireSwitchForAction).mockImplementation(guardFor(() => memberWith(storeId, EVERYTHING.switches)));
  });

  describe("saveProduct", () => {
    it("creates a new product with valid input", async () => {
      const fixtures = await seedStoreFixtures(storeId);
      const result = await saveProduct(null, null, {
        name: "Test Product",
        styleNumber: "TST-001",
        categoryId: fixtures.categoryId,
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });

      expect(result.status).toBe("saved");
      if (result.status === "saved") {
        expect(result.id).toMatch(/^[0-9a-f-]{36}$/);
      }
    });

    it("writes the typed price as cents, and refuses a bad one beside the field", async () => {
      const fixtures = await seedStoreFixtures(storeId);
      const base = { name: "Priced", styleNumber: "PRC-1", categoryId: fixtures.categoryId, color: "Blue", sizeRange: "S–L", status: "in_stock", overrides: { side_hung: null, face_out: null, folded: null } };
      const bad = await saveProduct(null, null, { ...base, price: "abc" });
      expect(bad.status === "invalid" && bad.errors.price).toBeTruthy();
      const saved = await saveProduct(null, null, { ...base, price: "$1,299.10" });
      expect(saved.status).toBe("saved");
      const [row] = await db.select({ priceCents: products.priceCents }).from(products).where(eq(products.id, (saved as { id: string }).id));
      expect(row.priceCents).toBe(129910);
    });

    it("returns invalid when schema validation fails", async () => {
      const result = await saveProduct(null, null, {
        name: "", // Empty name fails validation
        styleNumber: "TST-001",
        categoryId: "not-a-uuid",
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });

      expect(result.status).toBe("invalid");
      if (result.status === "invalid") {
        expect(result.errors.name).toBeDefined();
      }
    });

    it("returns invalid when productId and expectedVersion mismatch", async () => {
      // productId null but expectedVersion set
      const result1 = await saveProduct(null, 1, {
        name: "Test",
        styleNumber: "TST-001",
        categoryId: randomUUID(),
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });
      expect(result1.status).toBe("invalid");
      if (result1.status === "invalid") {
        expect(result1.errors.name).toContain("Reload");
      }

      // productId set but expectedVersion null
      const result2 = await saveProduct(randomUUID(), null, {
        name: "Test",
        styleNumber: "TST-001",
        categoryId: randomUUID(),
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });
      expect(result2.status).toBe("invalid");
    });

    it("returns conflict when productId is invalid UUID on edit", async () => {
      const result = await saveProduct("not-a-uuid", 1, {
        name: "Test",
        styleNumber: "TST-001",
        categoryId: randomUUID(),
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });
      expect(result.status).toBe("conflict");
    });

    it("returns conflict when expectedVersion is invalid on edit", async () => {
      const result = await saveProduct(randomUUID(), 0, {
        name: "Test",
        styleNumber: "TST-001",
        categoryId: randomUUID(),
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });
      expect(result.status).toBe("conflict");
    });

    it("updates a product with matching version", async () => {
      const fixtures = await seedStoreFixtures(storeId);
      const result = await saveProduct(fixtures.productId, fixtures.productVersion, {
        name: "Updated Name",
        styleNumber: fixtures.styleNumber,
        categoryId: fixtures.categoryId,
        color: "Red",
        sizeRange: "M–XXL",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });

      expect(result.status).toBe("saved");
    });

    it("returns conflict when version is stale on edit", async () => {
      const fixtures = await seedStoreFixtures(storeId);
      const result = await saveProduct(fixtures.productId, 999, {
        name: "Updated Name",
        styleNumber: fixtures.styleNumber,
        categoryId: fixtures.categoryId,
        color: "Red",
        sizeRange: "M–XXL",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });

      expect(result.status).toBe("conflict");
    });

    it("returns invalid when category no longer exists", async () => {
      const fixtures = await seedStoreFixtures(storeId);
      const result = await saveProduct(fixtures.productId, fixtures.productVersion, {
        name: "Test",
        styleNumber: fixtures.styleNumber,
        categoryId: randomUUID(), // Category doesn't exist
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });

      expect(result.status).toBe("invalid");
      if (result.status === "invalid") {
        expect(result.errors.categoryId).toContain("no longer exists");
      }
    });

    it("returns invalid for duplicate style number", async () => {
      const fixtures = await seedStoreFixtures(storeId);
      const duplicate = `DUP-${randomUUID().slice(0, 8)}`;

      // Create first product
      await saveProduct(null, null, {
        name: "First",
        styleNumber: duplicate,
        categoryId: fixtures.categoryId,
        color: "Blue",
        sizeRange: "S–L",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });

      // Try to create second with same style number
      const result = await saveProduct(null, null, {
        name: "Second",
        styleNumber: duplicate,
        categoryId: fixtures.categoryId,
        color: "Red",
        sizeRange: "M–XL",
        status: "in_stock",
        overrides: { side_hung: null, face_out: null, folded: null },
      });

      expect(result.status).toBe("invalid");
      if (result.status === "invalid") {
        expect(result.errors.styleNumber).toContain("already uses");
      }
    });
  });
});
