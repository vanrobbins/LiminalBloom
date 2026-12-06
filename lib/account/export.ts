// "Download my data" (0.8.10.5): everything about one account, as one plain object the browser saves as JSON. Columns are
// named one by one (never `select *`), so a token, a secret, a hash, a key, a counter or another person's id cannot ride along
// by accident; the test scans the serialized text for them. Rows are the person's own: what they made, were given, or that was
// addressed to their email. Work other members did in a shared store is not here.

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

type Row = Record<string, unknown>;
const rows = async (query: ReturnType<typeof sql>): Promise<Row[]> => (await db.execute(query)).rows as Row[];

export type DataExport = Record<string, unknown> & { exportedAt: string };

export async function exportMyData(userId: string): Promise<DataExport> {
  const [profile] = await rows(sql`select name, email, email_verified as "emailVerified", created_at as "createdAt", terms_version as "termsVersion", terms_accepted_at as "termsAcceptedAt", two_factor_enabled as "authenticatorApp" from "user" where id = ${userId}`);
  if (!profile) throw new Error("exportMyData: no such account");
  const email = String(profile.email).toLowerCase();
  const [emailSignIn, passkeys, sessions, memberships, companyRoles, status, plans, shared, help, tasks, invitations, ai, companyRequests] = await Promise.all([
    rows(sql`select 1 from account where user_id = ${userId} and provider_id = 'credential' and password is not null`),
    rows(sql`select p.name, p.created_at as "createdAt", l.used_at as "lastUsed" from passkey p left join passkey_last_used l on l.passkey_id = p.id where p.user_id = ${userId} order by p.created_at`),
    rows(sql`select created_at as "createdAt", updated_at as "lastActive", expires_at as "expiresAt", ip_address as "ipAddress", user_agent as "device" from session where user_id = ${userId} order by created_at`),
    rows(sql`select o.name as store, r.name as role, m.created_at as since from member m join organization o on o.id = m.organization_id left join role_definitions r on r.id = m.role_id and r.store_id = m.organization_id where m.user_id = ${userId} order by o.name`),
    rows(sql`select c.name as company, 'Owner' as role, null::text as region from companies c where c.owner_user_id = ${userId}
      union all select c.name, ra.role::text, g.name from role_assignments ra join companies c on c.id = ra.company_id left join regions g on g.company_id = ra.company_id and g.id = ra.region_id where ra.user_id = ${userId}`),
    rows(sql`select status, status_text as "statusText", updated_at as "savedAt" from account_settings where user_id = ${userId}`),
    rows(sql`select p.id, p.name, p.time_zone as "timeZone", p.created_at as "createdAt" from schedule_plans p where p.owner_id = ${userId} order by p.created_at`),
    rows(sql`select p.name as plan, s.role, s.created_at as "since" from schedule_plan_shares s join schedule_plans p on p.id = s.plan_id where s.email = ${email} or s.user_id = ${userId} order by p.name`),
    rows(sql`select h.kind, h.status, h.created_at as "createdAt",
        coalesce((select json_agg(json_build_object('from', case when m.from_admin then 'Liminal Bloom' else 'You' end, 'at', m.created_at, 'text', m.body) order by m.created_at) from help_messages m where m.request_id = h.id), '[]'::json) as messages
      from help_requests h where h.requester_id = ${userId} order by h.created_at`),
    rows(sql`select t.title, o.name as store, t.state, t.due_date as "dueDate", t.created_at as "createdAt", t.completed_at as "completedAt",
        (t.assigned_to = ${userId}) as "assignedToYou", (t.created_by = ${userId}) as "createdByYou", (t.completed_by = ${userId}) as "doneByYou"
      from tasks t join organization o on o.id = t.store_id where t.assigned_to = ${userId} or t.created_by = ${userId} or t.completed_by = ${userId} order by t.created_at`),
    rows(sql`select 'store' as kind, o.name as place, i.role, i.status, i.expires_at as "expiresAt", i.created_at as "sentAt" from invitation i join organization o on o.id = i.organization_id where lower(i.email) = ${email}
      union all select 'company', c.name, ci.role::text, ci.status::text, ci.expires_at, ci.created_at from company_invitations ci join companies c on c.id = ci.company_id where lower(ci.email) = ${email}`),
    rows(sql`select o.name as store, a.purpose, a.tokens_in as "inputSize", a.tokens_out as "outputSize", a.outcome, a.started_at as at from ai_requests a join organization o on o.id = a.store_id where a.user_id = ${userId} order by a.started_at`),
    rows(sql`select kind, company_name as "companyName", store_name as "storeName", status, decision_reason as "decisionReason", created_at as "createdAt" from company_requests where requester_id = ${userId} order by created_at`),
  ]);

  const personalSchedules = await Promise.all(
    plans.map(async ({ id, ...plan }) => ({
      ...plan,
      days: await rows(sql`select s.day, s.priorities,
          coalesce((select json_agg(json_build_object('name', pe.name, 'label', pe.role_label, 'arrivesAtMinute', pe.arrives_at) order by pe.position) from schedule_people pe where pe.schedule_id = s.id), '[]'::json) as people,
          coalesce((select json_agg(json_build_object('label', b.label, 'note', b.note, 'startsAtMinute', sl.starts_at, 'span', b.span, 'wholeTeam', b.whole_team) order by sl.starts_at) from schedule_blocks b join schedule_slots sl on sl.id = b.start_slot_id where b.schedule_id = s.id), '[]'::json) as blocks
        from schedules s where s.plan_id = ${id as string} order by s.day`),
      sharedWith: await rows(sql`select email, role, created_at as "since" from schedule_plan_shares where plan_id = ${id as string} order by email`),
    })),
  );

  return {
    exportedAt: new Date().toISOString(),
    termsVersion: profile.termsVersion,
    termsAcceptedAt: profile.termsAcceptedAt,
    profile: { name: profile.name, email: profile.email, emailConfirmed: profile.emailVerified, createdAt: profile.createdAt },
    signInMethods: { emailSignIn: emailSignIn.length > 0, authenticatorApp: profile.authenticatorApp === true, passkeys },
    sessions,
    memberships,
    companyRoles,
    status: status[0] ?? { status: "online", statusText: null },
    personalSchedules,
    sharedWithMe: shared,
    helpThreads: help,
    tasks,
    invitations,
    aiRequests: ai,
    companyRequests,
  };
}
