import { describe, expect, it } from "vitest";

import { companyEventText, platformEventText } from "./events-text";

describe("companyEventText", () => {
  it("says who did what, with the names the event kept", () => {
    expect(companyEventText({ event: "region_added", actorName: "Ana", detail: { name: "North" } })).toBe("Ana added the region North");
    expect(companyEventText({ event: "region_renamed", actorName: "Ana", detail: { from: "North", to: "Northeast" } })).toBe("Ana renamed the region North to Northeast");
    expect(companyEventText({ event: "store_moved", actorName: "Ana", detail: { store: "Pioneer Place", from: null, to: "North" } })).toBe("Ana moved Pioneer Place from No region to North");
    expect(companyEventText({ event: "store_added", actorName: "Ana", detail: { store: "Pioneer Place", region: null } })).toBe("Ana added Pioneer Place to No region");
    expect(companyEventText({ event: "volume_group_deleted", actorName: "Ana", detail: { name: "High" } })).toBe("Ana deleted the volume group High");
    expect(companyEventText({ event: "store_volume_set", actorName: "Ana", detail: { store: "Pioneer Place", from: null, to: "High" } })).toBe("Ana moved Pioneer Place from No volume group to High");
    expect(companyEventText({ event: "store_climate_set", actorName: "Ana", detail: { store: "Pioneer Place", from: null, to: "cold" } })).toBe("Ana set the climate of Pioneer Place from same as its region to cold");
    expect(companyEventText({ event: "company_renamed", actorName: "Ana", detail: { from: "Acme", to: "Acme West" } })).toBe("Ana renamed the company from Acme to Acme West");
  });

  it("words a stock send", () => {
    expect(companyEventText({ event: "stock_sent", actorName: "Ana", detail: { product: "Linen pant", target: "High", reached: 6, skipped: 2 } })).toBe("Ana sent Linen pant to High: 6 stores reached");
    expect(companyEventText({ event: "stock_sent", actorName: "Ana", detail: { product: "Linen pant", target: "Elm St", reached: 1 } })).toBe("Ana sent Linen pant to Elm St: 1 store reached");
  });

  it("words the people events", () => {
    expect(companyEventText({ event: "company_invitation_created", actorName: "Ana", detail: { email: "b@x.co", role: "Regional Manager", region: "North" } })).toBe("Ana invited b@x.co as Regional Manager for North");
    expect(companyEventText({ event: "company_invitation_created", actorName: "Ana", detail: { email: "b@x.co", role: "Corporate Admin", region: null } })).toBe("Ana invited b@x.co as Corporate Admin");
    expect(companyEventText({ event: "company_invitation_cancelled", actorName: "Ana", detail: { email: "b@x.co" } })).toBe("Ana cancelled the invitation to b@x.co");
    expect(companyEventText({ event: "company_invitation_declined", actorName: "Bo", detail: { email: "b@x.co", role: "Corporate Admin" } })).toBe("Invitation for Corporate Admin declined.");
    expect(companyEventText({ event: "company_role_given", actorName: "Bo", detail: { role: "Regional Manager", region: "North" } })).toBe("Bo joined as Regional Manager for North");
    expect(companyEventText({ event: "company_region_changed", actorName: "Ana", detail: { person: "Bo", from: "North", to: "South" } })).toBe("Ana moved Bo from North to South");
    expect(companyEventText({ event: "company_role_removed", actorName: "Ana", detail: { person: "Bo", role: "Corporate Admin" } })).toBe("Ana removed Bo as Corporate Admin");
    expect(companyEventText({ event: "ownership_handed_off", actorName: "Ana", detail: { to: "Bo" } })).toBe("Ana handed ownership to Bo");
  });

  it("does not break on an event it does not know", () => {
    expect(companyEventText({ event: "future_thing", actorName: "Ana", detail: {} })).toBe("Ana made a change");
  });
});

describe("platformEventText", () => {
  it("names Liminal Bloom, the company and the reason, never a person", () => {
    expect(platformEventText({ event: "company_paused", actorName: "Admin Person", detail: {}, reason: "billing question" }, "Acme")).toBe("Liminal Bloom paused Acme: billing question");
    expect(platformEventText({ event: "company_restored", actorName: "Admin Person", detail: {} }, "Acme")).toBe("Liminal Bloom restored Acme");
  });
});
