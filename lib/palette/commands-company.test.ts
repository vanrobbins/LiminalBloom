// Company for company people only (spec 0.7.1 11).

import { describe, expect, it } from "vitest";

import { commandsFor } from "./commands";

describe("commandsFor: Company", () => {
  it("offers Company to a company person, going to /company, even with only the view switch", () => {
    const company = commandsFor({ switches: ["view"] }, [], "s1", "light", false, true).find((c) => c.label === "Company");
    expect(company).toMatchObject({ kind: "page", target: { href: "/company" } });
  });

  it("offers Company roles to a company person, going to /company/roles", () => {
    const roles = commandsFor({ switches: ["view"] }, [], "s1", "light", false, true).find((c) => c.label === "Company roles");
    expect(roles).toMatchObject({ kind: "page", target: { href: "/company/roles" } });
    expect(commandsFor({ switches: ["view"] }, [], "s1", "light").map((c) => c.label)).not.toContain("Company roles");
  });

  it("leaves Company roles out for a company-only person, who has no store", () => {
    const labels = commandsFor({ switches: ["view"] }, [], "", "light", false, true).map((c) => c.label);
    expect(labels).toContain("Company");
    expect(labels).not.toContain("Company roles");
  });

  it("does not offer it to anyone else", () => {
    expect(commandsFor({ switches: ["view"] }, [], "s1", "light").map((c) => c.label)).not.toContain("Company");
    expect(commandsFor({ switches: ["view"] }, [], "s1", "light", true, false).map((c) => c.label)).not.toContain("Company");
  });
});

describe("commandsFor: a company store's definitions", () => {
  const editor = { switches: ["view", "products.edit"] as never };
  const labels = (locked: boolean) => commandsFor(editor, [], "s1", "light", false, true, locked).map((c) => c.label);

  it("offers Add product and Categories to an editor", () => {
    expect(labels(false)).toEqual(expect.arrayContaining(["Add product", "Categories"]));
  });

  it("leaves them out when the definitions are the company's and the person can't edit them", () => {
    expect(labels(true)).not.toContain("Add product");
    expect(labels(true)).not.toContain("Categories");
  });
});

describe("commandsFor: Import products", () => {
  const standalone = [{ id: "s1", name: "Main St" }];
  const companyStore = [{ id: "s1", name: "Main St", companyId: "c1", companyName: "Acme" }];
  const importOf = (holder: string[], stores: typeof standalone | typeof companyStore, active: string, locked = false, companyCatalog = false) =>
    commandsFor({ switches: holder as never }, stores, active, "light", false, companyCatalog, locked, null, companyCatalog).filter((c) => c.label === "Import products");

  it("goes to /products/import for a standalone store's editor", () => {
    expect(importOf(["view", "products.edit"], standalone, "s1")).toMatchObject([{ kind: "action", target: { href: "/products/import" } }]);
  });

  it("is left out without products.edit and when the definitions are locked", () => {
    expect(importOf(["view"], standalone, "s1")).toEqual([]);
    expect(importOf(["view", "products.edit"], companyStore, "s1", true)).toEqual([]);
  });

  it("goes to the company catalog for a company.catalog holder in a company store, and for a company-only person", () => {
    expect(importOf(["view", "products.edit"], companyStore, "s1", false, true)).toMatchObject([{ target: { href: "/company/catalog/import" } }]);
    expect(importOf([], [], "", false, true)).toMatchObject([{ target: { href: "/company/catalog/import" } }]);
  });

  it("is not offered for a company store to someone without company.catalog, whatever their store switches", () => {
    expect(importOf(["view", "products.edit"], companyStore, "s1")).toEqual([]);
  });
});
