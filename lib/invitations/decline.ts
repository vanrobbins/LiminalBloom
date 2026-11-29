// Declining an invitation (spec 0.7.2a 3 rule 3). Same identity rule as accepting: the person and their email come from
// the action's session, and ONE statement flips the invitation and writes the event row, so neither exists without the
// other. The conditions sit in the statement itself, so a decline racing an accept (or a cancel) cannot both win: the
// invitation must still be pending and unexpired, addressed to this email, and its inviter must still be able to grant
// the role (a lapsed invitation is dead, nothing to say no to). A store invitation becomes Better Auth's own
// 'rejected', a company one 'declined'. Company id is tried first, as accept does. Runs as the table owner. The event keeps actor_id but its actor_name is the neutral "Invitee" and its detail has no
// person name: the inviter typed an address they may only have guessed, and the log must not tell them whose it is.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";
import { inviterMayGrant } from "@/lib/access/invitation-lapse";
import { lookInvitation, type InvitationState } from "@/lib/access/invitation-look";
import { inviterMayGrantCompany, roleNameSql } from "@/lib/companies/authority";
import { lookCompanyInvitation } from "@/lib/companies/invite-look";

export type DeclineOutcome = { status: "declined"; placeName: string } | { status: Exclude<InvitationState["state"], "ready" | "signed-out"> | "stale" };

type Person = { id: string; name: string; email: string };

/** The look's refusal for a decline that wrote nothing; ready and signed-out (the look says go ahead, yet nothing was written) are "stale". */
const refusal = (look: InvitationState | null): DeclineOutcome => (!look || look.state === "ready" || look.state === "signed-out" ? { status: "stale" } : { status: look.state });

async function declineCompany(person: Person, invitationId: string, now: Date): Promise<DeclineOutcome | null> {
  const known = await db.execute(sql`select 1 from company_invitations where id = ${invitationId}`);
  if (known.rows.length === 0) return null;
  const email = person.email.trim().toLowerCase();
  const { rows } = await db.execute<{ company_name: string }>(sql`
    with taken as (
      update company_invitations i set status = 'declined'
      where i.id = ${invitationId}::text and i.status = 'pending' and i.expires_at > ${now.toISOString()}::timestamptz
        and lower(i.email) = ${email}::text
        and ${inviterMayGrantCompany(sql`i.company_id`, sql`i.role`, sql`i.inviter_id`, true)}
      returning i.company_id, i.role, i.email),
    named as (
      select t.company_id, t.email, ${roleNameSql(sql`t.role`)} as role_name, c.name as company_name
      from taken t join companies c on c.id = t.company_id),
    logged as (
      insert into company_events (company_id, actor_id, actor_name, event, detail)
      select company_id, ${person.id}::text, 'Invitee', 'company_invitation_declined',
        jsonb_build_object('email', email, 'role', role_name)
      from named returning id)
    select company_name from named`);
  if (rows[0]) return { status: "declined", placeName: rows[0].company_name };
  return refusal(await lookCompanyInvitation(invitationId, { id: person.id, email }, now));
}

export async function declineInvitation(person: Person, invitationId: string, now: Date = new Date()): Promise<DeclineOutcome> {
  const company = await declineCompany(person, invitationId, now);
  if (company) return company;
  const nowText = now.toISOString();
  const email = person.email.trim().toLowerCase();
  const { rows } = await db.execute<{ store_name: string }>(sql`
    with taken as (
      update invitation i set status = 'rejected'
      where i.id = ${invitationId}::text and i.status = 'pending' and i.expires_at > ${nowText}::timestamp
        and exists (select 1 from role_definitions r where r.store_id = i.organization_id and r.id = i.role_id)
        and lower(i.email) = ${email}::text
        and ${inviterMayGrant(sql`i.organization_id`, sql`i.role_id`, sql`i.inviter_id`, true)}
      returning i.organization_id, i.role_id),
    named as (
      select t.organization_id, r.name as role_name, o.name as store_name
      from taken t
      join role_definitions r on r.store_id = t.organization_id and r.id = t.role_id
      join organization o on o.id = t.organization_id),
    logged as (
      insert into access_events (store_id, actor_id, actor_name, event, detail)
      select organization_id, ${person.id}::text, 'Invitee', 'invitation_declined',
        jsonb_build_object('email', ${email}::text, 'role', role_name)
      from named returning id)
    select store_name from named`);
  if (rows[0]) return { status: "declined", placeName: rows[0].store_name };
  return refusal(await lookInvitation(invitationId, { id: person.id, email }, now));
}
