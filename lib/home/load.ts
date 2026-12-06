// Everything Home shows, for one viewer (spec 0.7.0.6 section 5.4). `readsFor` says
// which reads this viewer needs and only those run, together; a card's data goes
// into the result only when the viewer holds its switches, so a viewer is never
// sent (and the loader never reads) what they may not see. Emails live in the
// invitation rows and the change lines, which only people.manage reaches.

import "server-only";

import { invitationRowsFor, memberCount } from "@/lib/access/people";
import { readActivity } from "@/lib/access/roles-read";
import type { Member } from "@/lib/current-member";
import { loadLayout } from "@/lib/layout/load";
import { addDays } from "@/lib/stock/week";
import { storeStartedOn, thisWeeksLog } from "@/lib/stock/stock-logs";
import { planogramList } from "@/lib/planograms/list";
import { planogramSummaries } from "@/lib/planograms/queries";
import { storeTimezone } from "@/lib/store-settings";
import { vmTimeHub } from "@/lib/schedule/coverage";
import { homeTasks } from "@/lib/tasks/hub";
import { storeToday } from "@/lib/time/format";

import { isCompanyStore } from "@/lib/catalog/definitions-locked";

import { readConnection } from "@/lib/ai/connection";
import { aiEnabled } from "@/lib/ai/enabled";
import { usageFor } from "@/lib/ai/usage";

import { setupFacts } from "@/lib/setup/facts";
import { readSkips } from "@/lib/setup/skips";
import { setupProgress } from "@/lib/setup/steps";

import { cardAllowed, partAllowed, readsFor } from "./cards";
import { fixturesWithoutPlanogram, planogramWork } from "./planogram-work";
import { homeReads } from "./queries";
import { yourDrafts } from "./your-drafts";
import type { AiWeek, ChangeRow, HomeData, InvitationRow, NotPlaced, SoldOut } from "./types";

const CHANGES_SHOWN = 5;

/** The week's AI use, or null when the store has no connection or nothing was asked or stopped this week. */
async function aiWeek(storeId: string, zoneRead: Promise<string>, now: Date): Promise<AiWeek | null> {
  if (!(await readConnection(storeId))) return null;
  const usage = await usageFor(storeId, await zoneRead, now);
  if (usage.week === 0 && usage.cappedWeek === 0) return null;
  const top = usage.people.filter((p) => p.week > 0).sort((a, b) => b.week - a.week || a.name.localeCompare(b.name))[0];
  return { requests: usage.week, stopped: usage.cappedWeek, top: top ? { name: top.name, count: top.week } : null };
}

export async function loadHome(member: Member, now: Date = new Date()): Promise<HomeData> {
  const storeId = member.activeStoreId;
  const reads = readsFor(member);
  // The store's today judges every date on Home (overdue planograms, overdue tasks): one read of the zone serves both.
  const zoneRead = storeTimezone(storeId);
  const [layout, summaries, zone, batch, invitations, members, activity, taskReads, vmTimeRead, stockRead, aiRead] = await Promise.all([
    reads.planograms ? loadLayout(storeId) : null,
    reads.summaries ? planogramSummaries(storeId) : null,
    reads.summaries ? zoneRead : null,
    reads.batch ? homeReads(storeId, { soldOut: reads.soldOut, unplaced: partAllowed(member, "notPlaced.products"), soldOutList: reads.soldOutList, onSale: reads.onSale, review: reads.review, ownRoundsOf: reads.drafts ? member.user.id : null, now }) : null,
    reads.invitations ? invitationRowsFor(member, now) : null,
    reads.invitations ? memberCount(storeId, member.user.id) : null,
    reads.activity ? readActivity(member, CHANGES_SHOWN) : null,
    zoneRead.then((zone) => homeTasks(storeId, member.user.id, storeToday(zone, now), { yours: reads.tasks, team: reads.teamTasks })),
    // "VM time" (0.8.2) is its own gated entry, as the task reads are: the batch has no room for it.
    reads.vmTime ? zoneRead.then((zone) => vmTimeHub(storeId, storeToday(zone, now))) : null,
    // "Weekly stock log" (0.8.5, stock.report): is last week's log in? Same zone read as the tasks.
    reads.stockLog ? zoneRead.then(async (zone) => ({ log: await thisWeeksLog(storeId, zone, now), started: await storeStartedOn(storeId, zone) })) : null,
    // "AI this week" (0.8.7, ai.connect): only while AI is on and connected; the week's usage in the store's zone.
    reads.ai && aiEnabled() ? aiWeek(storeId, zoneRead, now) : null,
  ]);

  const data: HomeData = {};
  const groups = layout && summaries ? planogramList(layout, summaries) : null;
  // Setup's facts come only from reads that ran; a fact that wasn't read belongs to a row the viewer's switches already hide.
  const invitationRows: InvitationRow[] | null = invitations && invitations.map((i) => ({ id: i.id, email: i.email, roleName: i.roleName, state: i.declined ? "declined" : i.expired ? "expired" : i.lapsed ? "lapsed" : "pending", expiresAt: new Date(i.expiresAt) }));

  if (cardAllowed(member, "setup")) {
    const facts = setupFacts({ layout, summaries, productCount: batch?.productCount ?? null, memberCount: members, pendingInvitations: invitationRows?.filter((i) => i.state === "pending").length ?? 0, isCompanyStore: isCompanyStore(member) });
    // "Set up the store" (0.8.9): its facts come from the reads above. The Hub shows neither the AI step nor the planogram's
    // Auto-Build line, so no AI status is read; the stored skips are read only while a required step is still open.
    let progress = setupProgress(facts, member, [], null);
    if (progress.remaining > 0) progress = setupProgress(facts, member, await readSkips(storeId), null);
    data.setup = progress;
  }
  // A task card with nothing to say is left out of the data, as the others are (the cards hide at zero too).
  if (taskReads.yours && taskReads.yours.total > 0 && cardAllowed(member, "yourTasks")) data.yourTasks = taskReads.yours;
  if (taskReads.team && taskReads.team.total > 0 && cardAllowed(member, "teamTasks")) data.teamTasks = taskReads.team;
  if (vmTimeRead && cardAllowed(member, "vmTime")) data.vmTime = vmTimeRead;
  if (groups && zone && cardAllowed(member, "planograms")) data.planograms = planogramWork(groups, storeToday(zone, now));
  if (invitationRows && cardAllowed(member, "invitations")) data.invitations = invitationRows;
  if (batch && cardAllowed(member, "notPlaced")) {
    const parts: NotPlaced = {};
    if (partAllowed(member, "notPlaced.products")) parts.products = batch.unplacedCount ?? 0;
    if (groups && partAllowed(member, "notPlaced.fixtures")) parts.fixtures = fixturesWithoutPlanogram(groups);
    data.notPlaced = parts;
  }
  // Sold out's parts: each only for a viewer who holds its switch (a part not read is null and so left out).
  if (cardAllowed(member, "soldOut")) {
    const parts: SoldOut = {};
    if (batch?.soldOutList && batch.soldOutList.count > 0 && partAllowed(member, "soldOut.list")) parts.list = batch.soldOutList;
    if (batch?.soldOutCount != null && partAllowed(member, "soldOut.onDisplay")) parts.onDisplay = batch.soldOutCount;
    if (parts.list || parts.onDisplay !== undefined) data.soldOut = parts;
  }
  if (batch?.onSale && batch.onSale.count > 0 && cardAllowed(member, "onSale")) data.onSale = batch.onSale;
  // A store made after that week ended has no log to be late with.
  if (stockRead && stockRead.log.sent === null && (stockRead.started === null || stockRead.started < addDays(stockRead.log.week, 7)) && cardAllowed(member, "stockLog")) data.stockLog = { week: stockRead.log.week };
  if (aiRead && cardAllowed(member, "ai")) data.ai = aiRead;
  if (batch?.waiting && cardAllowed(member, "review")) data.review = { ...batch.waiting, now };
  if (batch?.ownRounds && cardAllowed(member, "drafts")) data.drafts = yourDrafts(batch.ownRounds, now);
  if (batch && cardAllowed(member, "published")) data.published = batch.recentPublishes;
  if (activity && cardAllowed(member, "changes")) data.changes = activity.map((a): ChangeRow => ({ id: a.id, text: a.text, at: new Date(a.at) }));
  return data;
}
