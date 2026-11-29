// The company's waiting invitations (spec 0.7.2a 3 rule 5): a declined one is listed while unexpired, marked declined,
// and drops off once it has expired, like an expired pending one.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db";
import { companyInvitations } from "@/db/schema";
import { dropPeople } from "@/lib/access/test-roles";
import { declineInvitation } from "@/lib/invitations/decline";
import { dropStores } from "@/lib/products/test-stores";

import { createCompanyInvitation } from "./invite";
import { companyPeople } from "./people-read";
import { dropCompanies, emailOf, makeBareAccount, makeStaffedCompany } from "./test-companies";

afterAll(async () => {
  await dropStores();
  await dropCompanies();
  await dropPeople();
});

type Staffed = Awaited<ReturnType<typeof makeStaffedCompany>>;

async function invite(s: Staffed) {
  const who = await makeBareAccount("waiter");
  const email = await emailOf(who);
  const out = await createCompanyInvitation(s.company.id, { userId: s.owner, role: "owner", name: "Inviter" }, email, "corporate_admin", null);
  if (out.status !== "created") throw new Error(`not created: ${out.status}`);
  return { id: out.id, person: { id: who, name: "Wes Waiter", email } };
}

const viewer = (s: Staffed) => ({ id: s.company.id, name: "Test company", role: "owner" as const, regionId: null, regionName: null, switches: [] });

describe("companyPeople waiting invitations", { timeout: 30_000 }, () => {
  it("lists an unexpired declined invitation as declined, and drops one that has expired", async () => {
    const s = await makeStaffedCompany("people-declined");
    const declined = await invite(s);
    expect((await declineInvitation(declined.person, declined.id)).status).toBe("declined");
    const aged = await invite(s);
    expect((await declineInvitation(aged.person, aged.id)).status).toBe("declined");
    await db.update(companyInvitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(companyInvitations.id, aged.id));
    const { invitations } = await companyPeople(viewer(s), s.owner);
    expect(invitations).toEqual([expect.objectContaining({ id: declined.id, email: declined.person.email, declined: true })]);
  });

  it("gives the same row for an address with an account as for one without: nothing reveals who has an account", async () => {
    const s = await makeStaffedCompany("people-same");
    const withAccount = await invite(s);
    const withoutEmail = `nobody_${withAccount.id.slice(0, 8)}@example.test`;
    const without = await createCompanyInvitation(s.company.id, { userId: s.owner, role: "owner", name: "Inviter" }, withoutEmail, "corporate_admin", null);
    if (without.status !== "created") throw new Error(`not created: ${without.status}`);
    const { invitations } = await companyPeople(viewer(s), s.owner);
    const a = invitations.find((i) => i.id === withAccount.id)!;
    const b = invitations.find((i) => i.id === without.id)!;
    const apart = ({ id, email, expiresAt, ...rest }: (typeof invitations)[number]) => rest;
    expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort());
    expect(apart(a)).toEqual(apart(b));
  });

  it("does not mark a pending invitation as declined", async () => {
    const s = await makeStaffedCompany("people-pending");
    const pending = await invite(s);
    const { invitations } = await companyPeople(viewer(s), s.owner);
    expect(invitations).toEqual([expect.objectContaining({ id: pending.id, declined: false })]);
  });
});
