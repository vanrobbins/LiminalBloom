import { describe, expect, it } from "vitest";

import { activityText } from "@/lib/access/roles-activity";

import { companyEventText } from "./events-text";
import { wideCompanyEventText, wideStoreEventText } from "./wide-roles-activity";

describe("company-wide role events in words", () => {
  const store = (event: string, detail: Record<string, unknown>) => activityText(event, "Mara", { company: "Acme", ...detail }, true);

  it("reads in a store's Recent changes with the company beside the person", () => {
    expect(store("wide_role_created", { role: "Educator" })).toBe("Mara (Acme) added Educator");
    expect(store("wide_role_renamed", { from: "Educator", to: "Trainer" })).toBe("Mara (Acme) renamed Educator to Trainer");
    expect(store("wide_role_switches_changed", { role: "Educator", added: ["products.sale"], removed: ["products.stock"] })).toBe("Mara (Acme) changed Educator: turned on Run sales; turned off Mark sold out");
    expect(store("wide_role_two_factor_changed", { role: "Educator", on: true })).toBe("Mara (Acme) made Educator require two-factor sign-in");
    expect(store("wide_role_moved", { role: "Educator", past: "Sales Associate", direction: "up" })).toBe("Mara (Acme) moved Educator above Sales Associate");
    expect(store("wide_role_deleted", { role: "Educator", people: 2, movedTo: "Sales Associate" })).toBe("Mara (Acme) deleted Educator and moved 2 people to Sales Associate");
  });

  it("drops the parentheses when no company is named", () => {
    expect(wideStoreEventText("wide_role_created", "Mara", { role: "Educator" })).toBe("Mara added Educator");
  });

  it("reads on the company page by name of the company-wide role", () => {
    expect(companyEventText({ event: "wide_role_created", actorName: "Mara", detail: { role: "Educator" } })).toBe("Mara added the company-wide role Educator");
    expect(wideCompanyEventText("wide_role_renamed", "Mara", { from: "Educator", to: "Trainer" })).toBe("Mara renamed the company-wide role Educator to Trainer");
    expect(wideCompanyEventText("wide_role_two_factor_changed", "Mara", { role: "Educator", on: false })).toBe("Mara stopped the company-wide role Educator requiring two-factor sign-in");
  });
});
