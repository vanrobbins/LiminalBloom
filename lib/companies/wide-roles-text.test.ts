import { describe, expect, it } from "vitest";

import { nestingText, type NestingProblem } from "@/lib/access/nesting";

import { WIDE_ROLE_CAP, capText, companySetsRoleText, nameTakenInStoreText, nestingInNewStoreText, nestingInStoreText, reviewStoresLine } from "./wide-roles-text";

const problem: NestingProblem = { role: { id: "r1", name: "Educator" }, other: { id: "r2", name: "Sales Associate" }, switch: "products.edit", direction: "on" };

describe("company-wide role texts (spec 0.7.1d, 5.3)", () => {
  it("the cap is 20 and the text names it", () => {
    expect(WIDE_ROLE_CAP).toBe(20);
    expect(capText()).toBe("A company can have 20 company-wide roles.");
  });

  it("a name taken in a store names the store and the role", () => {
    expect(nameTakenInStoreText("Pioneer Place", "Educator")).toBe("Pioneer Place already has a role called Educator. Rename it there first, or pick another name.");
  });

  it("a nesting problem is the store editor's sentence prefixed with the store", () => {
    expect(nestingInStoreText("Pioneer Place", problem)).toBe(`In Pioneer Place: ${nestingText(problem)}`);
    expect(nestingInStoreText("Pioneer Place", problem, true)).toBe(`In Pioneer Place: ${nestingText(problem, true)}`);
    expect(nestingInStoreText("Pioneer Place", problem)).toBe("In Pioneer Place: Sales Associate can't edit products, so Educator can't either.");
  });

  it("the review line says all stores, or the one store", () => {
    expect(reviewStoresLine(["Pioneer Place", "Mill Street", "A", "B", "C", "D"])).toBe("In all 6 stores.");
    expect(reviewStoresLine(["Pioneer Place", "Mill Street"])).toBe("In all 2 stores.");
    expect(reviewStoresLine(["Pioneer Place"])).toBe("In Pioneer Place.");
    expect(reviewStoresLine([])).toBe("");
  });

  it("a store-side edit of a copy points to the Company page", () => {
    expect(companySetsRoleText("Acme")).toBe("Acme sets this role. Change it on the Company page.");
  });
});

describe("a refusal about a store that does not exist yet", () => {
  it("says it is a new store", () => {
    expect(nestingInNewStoreText(problem)).toBe("In a new store: Sales Associate can't edit products, so Educator can't either.");
  });
});
