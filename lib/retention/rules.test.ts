import { describe, expect, it } from "vitest";

import { BATCH, deleteSql, RETENTION_RULES } from "./rules";

const byId = (id: string) => RETENTION_RULES.find((rule) => rule.id === id)!;

describe("retention rules", () => {
  it("lists every table of the DECISIONS line, once each", () => {
    expect(RETENTION_RULES.map((r) => r.table).sort()).toEqual(
      [
        "access_events",
        "ai_requests",
        "company_events",
        "company_invitations",
        "company_requests",
        "help_requests",
        "invitation",
        "key_events",
        "platform_events",
        "schedule_plan_shares",
        "session",
        "store_deletions",
        "verification",
      ].sort(),
    );
  });

  it("uses the exact ages", () => {
    expect(byId("sessions").where).toContain("interval '30 days'");
    expect(byId("verifications").where).toBe(`"expires_at" < now()`);
    expect(byId("invitations").where).toContain("interval '30 days'");
    expect(byId("company-invitations").where).toContain("interval '30 days'");
    // A decided invitation goes 30 days after it was made (it is decided within 48 hours), so never longer than 30 days after the decision.
    for (const id of ["invitations", "company-invitations"]) expect(byId(id).where).toContain(`"status" <> 'pending' and "created_at" < now() - interval '30 days'`);
    expect(byId("plan-shares").where).toContain("interval '90 days'");
    expect(byId("plan-shares").where).toContain(`"user_id" is null`);
    for (const id of ["access-events", "company-events", "platform-events", "key-events"]) expect(byId(id).where).toContain("interval '24 months'");
    expect(byId("store-deletions").where).toContain(`"cleanup_done_at" is not null`);
    expect(byId("store-deletions").where).toContain("interval '24 months'");
    // A company request is kept 24 months after it was decided or withdrawn (updated_at is the decision time); a waiting one is never deleted.
    expect(byId("company-requests").where).toBe(`"status" <> 'pending' and "updated_at" < now() - interval '24 months'`);
    expect(byId("help-requests").where).toContain(`"status" = 'closed'`);
    expect(byId("help-requests").where).toContain("interval '24 months'");
    expect(byId("ai-requests").where).toContain("interval '13 months'");
  });

  it("marks exactly the four insert-only tables as guarded, each at 24 months or more", () => {
    const guarded = RETENTION_RULES.filter((r) => r.guarded);
    expect(guarded.map((r) => r.table).sort()).toEqual(["company_events", "key_events", "platform_events", "store_deletions"]);
    for (const rule of guarded) expect(rule.where).toContain("interval '24 months'");
  });

  it("caps each statement at 5,000 rows", () => {
    expect(BATCH).toBe(5000);
    for (const rule of RETENTION_RULES) expect(deleteSql(rule)).toContain("limit 5000");
  });
});
