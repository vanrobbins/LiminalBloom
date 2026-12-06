import ts from "typescript";
import { describe, expect, it } from "vitest";

import { forbiddenProblem } from "./server-actions-forbidden";
import { exportsOf, guardProblem, hasUseServerDirective, isUseServerFile, sourceFiles } from "./server-actions-scan";

// Every exported function in a "use server" file is a public entry point (proposal §8.3,
// spec 0.7 §4.7). Each must start with a switch guard from lib/current-member.ts, so a new
// action cannot ship open. Written as a scan, in the pattern of components/ui/tooltip.test.tsx.
//
// "Start with" is checked, not just "mentions": the guard is awaited at the top level of the
// function body (not in a closure, a branch or the right side of && / ||), and no other await
// comes before it, so nothing can be written or read first.

// The root app only: apps/schedule has its own guard test (apps/schedule/app/guard.test.ts) with its own guard name.
const ROOT_APP_ROOTS = ["app", "lib", "components", "packages"];
const GUARD = "requireSwitchForAction";
// Liminal Bloom admin actions (spec 0.7.1 7.2): everything under app/admin awaits the admin guard, whose
// "forbidden" answer is branched on like the switch guard's. The setup and step-up actions are how an admin
// gets a fresh second factor, so they hold the account-level guard (an admin, factor state not asked).
const ADMIN_GUARD = "requirePlatformAdminForAction";
const ACCOUNT_GUARD = "requirePlatformAdminAccountForAction";
// /company's writes (spec 0.7.1 6.2): a company switch, not a store switch, branched on the same way.
const COMPANY_GUARD = "requireCompanyForAction";
const FORBIDDEN_GUARDS = [GUARD, ADMIN_GUARD, ACCOUNT_GUARD, COMPANY_GUARD];
const guardFor = (file: string) => (file.startsWith("app/admin/") ? ADMIN_GUARD : GUARD);

// Files off the plain rule, with reasons: `guard` is awaited instead; `first` lists the only awaits before it, in order.
type Exception = { guard: string; first: string[]; why: string };
const ALLOWED: Record<string, Exception> = {
  "app/create-store/actions.ts": { guard: "getCurrentMember", first: [], why: "store creation happens before the person has a store or a role, so there is no switch to hold; getCurrentMember is read first so a person whose role requires two-factor and who has none yet is refused (A3b)" },
  "app/invite/[id]/actions.ts": { guard: "getSession", first: ["headers"], why: "accepting is how a person with no store or role gets one; the session (its person and email) is the check, and the invitation must name that email. A person who still needs two-factor (needs-two-factor) may accept on purpose: the requirement is per store and role, so joining a store whose role does not require it is fine, and the new store's own requirement is enforced the next time that store is active. Declining (declineInvitationAction) is gated the same way: the session's person and email must match the invitation's, and it needs no store or role either" },
  "app/(auth)/verify-email/actions.ts": { guard: "getSession", first: ["headers"], why: "sending the confirmation link again is for the person at the sign-up screen (no session yet) as well as a signed-in one, so there is no guard to redirect on; the session's own address is used when there is one, a typed address is limited per address (1 a minute, 5 a day), and Better Auth answers the same whether or not it has an account" },
  "app/(app)/account/actions.ts": { guard: "requireAccountPerson", first: [], why: "changing your own password is for any signed-in member whatever their role, so there is no switch to hold; a person whose stores are all paused keeps their password (DECISIONS 11-23), so requireMember would send them away. requireAccountPerson redirects a signed-out visitor before anything is read" },
  "app/(app)/account/invitations-actions.ts": { guard: "requireSignedIn", first: [], why: "the in-app invitations switch is on Account and on /welcome, and a person with no store (Account sends them to /welcome) must still be able to turn it back on, so requireAccountPerson (which redirects no-store) would refuse exactly them. requireSignedIn redirects a signed-out visitor before anything is read; the setting is written for the session's own person only" },
  "app/(app)/account/status-actions.ts": { guard: "requireSignedIn", first: [], why: "the own presence status is set from the account menu on every screen, including /welcome for a person with no store, so requireAccountPerson (which redirects no-store) would refuse exactly them. requireSignedIn redirects a signed-out visitor before anything is read; the status is written for the session's own person only, never a user id from the browser" },
  "app/(app)/account/two-factor-actions.ts": { guard: "requireAccountPerson", first: [], why: "two-step sign-in is for any signed-in account whatever its role, and a person whose role requires it but who has none yet is who calls these: requireMember would send exactly them away. requireAccountPerson redirects a signed-out visitor before anything is read" },
  "app/(app)/account/passkey-actions.ts": { guard: "requireAccountPerson", first: [], why: "passkeys are for any signed-in account whatever its role, and a person whose role requires two-factor and who has none yet is who adds one (a passkey counts): requireMember would send exactly them away. requireAccountPerson redirects a signed-out visitor before anything is read" },
  "app/(app)/account/delete-actions.ts": { guard: "requireAccountHolder", first: [], why: "Delete account is offered on /agree to a person who has not agreed to the current terms (needs-terms), who no other guard lets in; requireAccountHolder redirects a signed-out or unconfirmed visitor before anything is read. The account is the session's own, never one from the browser, and confirmedAccountDelete asks for the typed email, the password, a current code when the app is on, and the admin step-up" },
  "app/(app)/account/export-actions.ts": { guard: "requireAccountHolder", first: [], why: "Download my data is offered on /agree to a person who has not agreed to the current terms (needs-terms), so requireMember and requireAccountPerson would send exactly them away. requireAccountHolder redirects a signed-out or unconfirmed visitor before anything is read; the export is for the session's own person only, after the password, 3 a day" },
  "app/agree/actions.ts": { guard: "requireAccountHolder", first: [], why: "agreeing is for a signed-in person who has not agreed yet (needs-terms), so no switch or role exists to hold and requireMember would send exactly them away. requireAccountHolder redirects a signed-out or unconfirmed visitor before anything is read; the write is for the session's own person only, and `next` is checked as a return path" },
  "app/(app)/switch-store-actions.ts": { guard: "requireAccountPerson", first: [], why: "switching is for any signed-in person who reaches the store, and a person whose role still needs two-factor may move to another of their stores (DECISIONS 11-23), so requireMember would send exactly them away. setActiveStore does the real check: it refuses a store they do not reach today. requireAccountPerson redirects a signed-out visitor before anything is read" },
  "app/(app)/help/actions.ts": { guard: "requireOpenAccount", first: [], why: "Help is for any signed-in account (an unconfirmed one too: requireOpenAccount is requireSignedIn without the /verify-email redirect), and the people who most need it have no store, no role or only paused stores (spec 0.7.1 9.3), so there is no switch to hold. requireOpenAccount redirects a signed-out visitor before anything is read; every statement then filters by the session's own person, and the context is built on the server" },
  "app/(app)/company/actions.ts": { guard: COMPANY_GUARD, first: [], why: "company writes hold a company switch (company.settings or company.structure) from the session, not a store switch: a company person may have no store at all. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/store-actions.ts": { guard: COMPANY_GUARD, first: [], why: "adding or deleting a store holds company.structure from the session, and a company person may have no store yet; the company is the person's own, never the browser's (a delete is pinned to it and re-checks the typed name and password). requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/people-actions.ts": { guard: COMPANY_GUARD, first: [], why: "company people writes hold company.people from the session, and a company person may have no store at all; the company and the actor's own company role are the person's, never the browser's, and each statement re-checks the rank rule. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/ownership-actions.ts": { guard: COMPANY_GUARD, first: [], why: "handing off ownership holds company.people from the session and then checks the person is the owner (a fact on the company, not a switch); the company is the person's own, and the write is pinned to the company version and the chosen corporate admin. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/roles/actions.ts": { guard: COMPANY_GUARD, first: [], why: "company-wide role writes (0.7.1d) hold company.roles from the session, not a store switch: they change every store of the person's own company, never one the browser names, and each statement re-checks the actor's company role and pins the company. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/catalog/actions.ts": { guard: COMPANY_GUARD, first: [], why: "assigning products holds company.assign from the session, and a regional manager's group is their own region only (lib/catalog/assign.ts checks it); the catalog comes from the person's company, never the browser. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/catalog/edit-actions.ts": { guard: COMPANY_GUARD, first: [], why: "catalog edits (0.7.3) hold company.catalog from the session, not a store switch: they change the person's own company's catalog through withCatalog, never one the browser names. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/catalog/style-actions.ts": { guard: COMPANY_GUARD, first: [], why: "style, colorway and size edits (0.7.4) hold company.catalog from the session, as the product edits do: they change the person's own company's catalog through withCatalog, never one the browser names. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/catalog/stock-actions.ts": { guard: COMPANY_GUARD, first: [], why: "sending and reading stock (0.7.4) hold company.stock from the session: the catalog comes from the person's company, a regional manager's target is a store in their region or their region (lib/stock/send-target.ts reads it from role_assignments), and reads filter to the region. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/weekly-actions.ts": { guard: COMPANY_GUARD, first: [], why: "reading weekly logs (0.7.9 F-S1) holds company.stock from the session: the company is the person's own, a regional manager reads their region only, and lib/stock/weekly-logs.ts checks the store and report against both, never taking them from the browser. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/catalog/import/actions.ts": { guard: COMPANY_GUARD, first: [], why: "importing products (0.8.6) holds company.catalog from the session, as the product edits do: rows are added to the person's own company's catalog, never one the browser names. requireCompanyForAction redirects a signed-out visitor before anything is read" },
  "app/(app)/company/catalog/read-actions.ts": { guard: "requireCatalogReader", first: [], why: "searching the catalog is for any company person, whatever their switches (a regional manager reads it too), so there is no switch to hold. requireCatalogReader is requireCompanyPerson plus the company's catalog: it redirects a signed-out visitor before anything is read, and a regional manager's counts are out of their own region" },
  "app/(app)/request-company/actions.ts": { guard: "requireSignedIn", first: [], why: "asking for a company, or to upgrade a store into one, is for any signed-in account (an upgrade request is checked against the person's own top role on that store), and the people who ask are mostly the ones with no store (spec 0.7.1 5.1), so there is no switch to hold. requireSignedIn redirects a signed-out visitor before anything is read; every statement then filters by the session's own person" },
  "app/admin/two-factor/actions.ts": { guard: ACCOUNT_GUARD, first: [], why: "setting up two-step sign-in is for an admin who does not have it yet, so the full admin guard (which wants a fresh factor) would refuse the one person who needs these" },
  "app/admin/verify/actions.ts": { guard: ACCOUNT_GUARD, first: [], why: "the step-up is how an admin with a missing or stale factor gets a fresh one, so the full admin guard would refuse the one person who needs it" },
  "app/(editor)/layout/edit/actions.ts": { guard: GUARD, first: ["getCurrentMember"], why: "the editor answers signed-out itself (its last change was not saved; the guard would redirect), so one getCurrentMember() comes first" },
};

describe("server actions are guarded (spec 0.7 §4.7)", () => {
  const everything = sourceFiles(ROOT_APP_ROOTS);
  const files = everything.filter(({ file, source }) => file.startsWith("app/") && isUseServerFile(source));

  it("finds the action files, so the scan cannot pass by looking at nothing", () => {
    const names = files.map((f) => f.file);
    for (const expected of ["app/(app)/store/actions.ts", "app/(app)/store/people-actions.ts", "app/(app)/store/roles/actions.ts", "app/(app)/products/status-actions.ts", "app/(app)/planograms/actions.ts", "app/(app)/planograms/adjust-actions.ts", "app/(editor)/layout/edit/actions.ts", "app/create-store/actions.ts", "app/admin/two-factor/actions.ts", "app/admin/two-factor/codes-actions.ts", "app/admin/verify/actions.ts", "app/(app)/help/actions.ts"]) {
      expect(names).toContain(expected);
    }
  });

  it("every exported action awaits requireSwitchForAction first (the allow-list is named, with its reason)", () => {
    const offenders = files.flatMap(({ file, source }) =>
      exportsOf(source).flatMap(({ name, fn, problem }) => {
        const { guard, first } = ALLOWED[file] ?? { guard: guardFor(file), first: [] };
        if (fn === null) return [`${file}: ${name} ${problem ?? "is not an async function the scan can check"}`];
        // Every awaited switch guard, not only the first, must be branched on (a second guard that depends on the data is the easy one to leave open).
        const why = guardProblem(fn, guard, first) ?? FORBIDDEN_GUARDS.map((g) => forbiddenProblem(fn, g)).find((p) => p !== null) ?? null;
        return why ? [`${file}: ${name} ${why}`] : [];
      }),
    );
    expect(offenders).toEqual([]);
  });

  it("no other source file has a \"use server\" directive the scan above did not check", () => {
    const checked = new Set(files.map((f) => f.file));
    const offenders = everything.filter(({ file, source }) => !checked.has(file) && hasUseServerDirective(source)).map((f) => f.file);
    expect(offenders).toEqual([]);
  });

  it("the allow-list holds only files that exist and still use \"use server\"", () => {
    for (const file of Object.keys(ALLOWED)) expect(files.map((f) => f.file)).toContain(file);
  });
});

describe("the forbidden-branch scan", () => {
  const problemIn = (body: string) => {
    const source = ts.createSourceFile("snippet.ts", `export async function act() {
${body}
}`, ts.ScriptTarget.Latest, true);
    return forbiddenProblem(exportsOf(source)[0].fn!, GUARD);
  };

  it("accepts a guard branched on in a variable or inline, whichever way round", () => {
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status === "forbidden") return 1;`)).toBeNull();
    expect(problemIn(`if ((await ${GUARD}("a")).status === "forbidden") return 1;`)).toBeNull();
    expect(problemIn(`const c = await ${GUARD}("a"); if ("forbidden" === c.status) return 1;`)).toBeNull();
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status === "forbidden") { log(); return 1; }`)).toBeNull();
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status === "forbidden") throw new Error("no");`)).toBeNull();
  });

  it("flags a second guard whose answer is never compared, and one thrown away", () => {
    expect(problemIn(`const a = await ${GUARD}("a"); if (a.status === "forbidden") return 1; const b = await ${GUARD}("b");`)).toContain("never checks b.status");
    expect(problemIn(`const a = await ${GUARD}("a"); if (a.status === "forbidden") return 1; await ${GUARD}("b");`)).toContain("without checking its status");
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status === "ok") return 1;`)).toContain("never checks c.status");
  });

  it("accepts the comparison in a ternary, behind a !, with the matching else, or joined only by ||", () => {
    expect(problemIn(`const c = await ${GUARD}("a"); return c.status === "forbidden" ? 1 : 2;`)).toBeNull();
    expect(problemIn(`const c = await ${GUARD}("a"); if (!(c.status !== "forbidden")) return 1;`)).toBeNull();
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status !== "forbidden") { work(); } else return 1;`)).toBeNull();
    expect(problemIn(`const c = await ${GUARD}("a"); if (x || c.status === "forbidden") return 1;`)).toBeNull();
    expect(problemIn(`if (x && (await ${GUARD}("a")).status === "forbidden") return 1;`)).toBeNull(); // the guard itself only runs when x holds
  });

  it("flags a comparison that does not alone decide the refusal: && with a variable, a taken branch that carries on, a missing else", () => {
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status === "forbidden" && x) return 1;`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); if (x && c.status === "forbidden") return 1;`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status === "forbidden") { log(); }`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status === "forbidden") log(); else return 1;`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status !== "forbidden") return 1;`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status !== "forbidden") { work(); } else { log(); }`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); if (c.status !== "forbidden" || x) return 1;`)).toContain("never checks c.status");
    expect(problemIn(`if ((await ${GUARD}("a")).status === "forbidden" && x) return 1;`)).toContain("never branches on it");
    expect(problemIn(`const c = await ${GUARD}("a"); const v = c.status === "forbidden" ? 1 : 2; work(); return v;`)).toContain("never checks c.status");
  });

  it("flags the variable and switch forms on purpose: the check must be an inline if or ternary on .status", () => {
    expect(problemIn(`const c = await ${GUARD}("a"); const gone = c.status === "forbidden"; if (gone) return 1;`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); switch (c.status) { case "forbidden": return 1; }`)).toContain("never checks c.status");
  });

  it("flags a comparison that is not the condition of an if or ternary: assigned, passed on, or returned as it is", () => {
    expect(problemIn(`const c = await ${GUARD}("a"); const gone = c.status === "forbidden"; return 1;`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); log(c.status === "forbidden"); return 1;`)).toContain("never checks c.status");
    expect(problemIn(`const c = await ${GUARD}("a"); return c.status === "forbidden";`)).toContain("never checks c.status");
    expect(problemIn(`const gone = (await ${GUARD}("a")).status === "forbidden"; return 1;`)).toContain("never branches on it");
  });

  it("flags a guard whose answer is only checked before it was awaited, such as an earlier variable of the same name", () => {
    expect(problemIn(`{ const c = await ${GUARD}("a"); if (c.status === "forbidden") return 1; } { const c = await ${GUARD}("b"); return 2; }`)).toContain("never checks c.status");
  });
});
