import { describe, expect, it } from "vitest";

import { activityText } from "./roles-activity";

describe("activityText", () => {
  const line = (event: string, detail: Record<string, unknown>, emails = true) => activityText(event, "Van Robbins", detail, emails);

  it("reads each role event as a sentence", () => {
    expect(line("role_created", { role: "Educator" })).toBe("Van Robbins added the role Educator");
    expect(line("role_two_factor_changed", { role: "Educator", on: true })).toBe("Van Robbins made Educator require two-factor sign-in");
    expect(line("role_two_factor_changed", { role: "Educator", on: false })).toBe("Van Robbins stopped Educator requiring two-factor sign-in");
    expect(line("role_renamed", { from: "Sales Associate", to: "Educator" })).toBe("Van Robbins renamed Sales Associate to Educator");
    expect(line("role_reordered", { role: "Educator", past: "Sales Associate", direction: "up" })).toBe("Van Robbins moved Educator above Sales Associate");
    expect(line("role_reordered", { role: "Educator", past: "Sales Associate", direction: "down" })).toBe("Van Robbins moved Educator below Sales Associate");
    expect(line("role_reset", { role: "Visual Merchandising Worker" })).toBe("Van Robbins reset Visual Merchandising Worker to its default");
    expect(line("role_deleted", { role: "Educator", movedTo: "Sales Associate", people: 3 })).toBe("Van Robbins deleted Educator and moved 3 people to Sales Associate");
    expect(line("role_deleted", { role: "Educator", people: 1, movedTo: "Sales Associate" })).toContain("moved 1 person to");
    expect(line("role_deleted", { role: "Educator", people: 0 })).toBe("Van Robbins deleted Educator");
  });

  it("names the permissions turned on and off by their labels", () => {
    expect(line("role_switches_changed", { role: "Educator", added: ["products.sale"], removed: ["products.stock"] })).toBe("Van Robbins changed Educator: turned on Run sales; turned off Mark sold out");
    expect(line("role_switches_changed", { role: "Educator", added: [], removed: ["products.stock", "not.a.switch"] })).toBe("Van Robbins changed Educator: turned off Mark sold out");
    expect(line("role_switches_changed", { role: "Educator" })).toBe("Van Robbins changed Educator");
  });

  it("reads the people events", () => {
    expect(line("member_role_changed", { person: "Jane Park", from: "Sales Associate", to: "Visual Merchandising Worker" })).toBe("Van Robbins changed Jane Park from Sales Associate to Visual Merchandising Worker");
    expect(line("member_removed", { person: "Jane Park" })).toBe("Van Robbins removed Jane Park");
    expect(line("invitation_accepted", { role: "Sales Associate" })).toBe("Van Robbins joined as Sales Associate");
    expect(line("invitation_declined", { person: "Jane Park", email: "jane@x.com", role: "Sales Associate" })).toBe("Invitation for Sales Associate declined.");
    expect(line("invitation_declined", { person: "Jane Park", email: "jane@x.com", role: "Sales Associate" })).not.toContain("Jane Park");
    expect(line("invitation_declined", { person: "Jane Park", email: "jane@x.com", role: "Sales Associate" }, false)).not.toContain("jane@x.com");
    expect(line("member_left_company", { person: "Jane Park" })).toBe("Jane Park left for another company");
    expect(line("store_joined_company", { company: "Acme" })).toBe("This store became part of Acme");
    expect(line("store_key_rotated", { version: 3 })).toBe("Van Robbins rotated the store's encryption key");
    expect(line("ai_connected", { provider: "anthropic" })).toBe("Van Robbins connected AI");
    expect(line("ai_key_replaced", {})).toBe("Van Robbins replaced the AI key");
    expect(line("ai_model_changed", { from: "a", to: "b" })).toBe("Van Robbins changed the AI model");
    expect(line("ai_cap_changed", { from: null, to: 20 })).toBe("Van Robbins set the AI daily limit to 20 per person");
    expect(line("ai_cap_changed", { from: 20, to: null })).toBe("Van Robbins removed the AI daily limit");
    expect(line("ai_disconnected", {})).toBe("Van Robbins removed the AI connection");
    expect(line("store_renamed", { from: "Pioneer Place", to: "Riverside" })).toBe("Van Robbins renamed the store from Pioneer Place to Riverside");
  });

  it("reads Liminal Bloom's pause and restore without a reason", () => {
    expect(line("store_paused", {})).toBe("Van Robbins paused the store");
    expect(line("store_restored", {})).toBe("Van Robbins restored the store");
  });

  it("shows an invitation's email only to someone who may manage people", () => {
    const detail = { email: "jane@x.com", role: "Sales Associate" };
    expect(line("invitation_created", detail)).toBe("Van Robbins invited jane@x.com as Sales Associate");
    expect(line("invitation_cancelled", detail)).toBe("Van Robbins cancelled the invitation for jane@x.com");
    for (const event of ["invitation_created", "invitation_cancelled"]) expect(line(event, detail, false)).not.toContain("jane@x.com");
    expect(line("invitation_created", detail, false)).toBe("Van Robbins created an invitation as Sales Associate");
    expect(line("invitation_cancelled", detail, false)).toBe("Van Robbins cancelled an invitation");
  });

  it("says 'made a change' for an event it doesn't know, and survives a detail of the wrong shape", () => {
    expect(line("role_teleported", { role: "Educator" })).toBe("Van Robbins made a change");
    expect(line("role_renamed", { from: 1, to: null })).toBe("Van Robbins renamed a role to a new name");
    expect(line("role_switches_changed", { role: "Educator", added: "products.sale" })).toBe("Van Robbins changed Educator");
  });
});
