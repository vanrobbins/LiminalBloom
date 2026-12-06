// The pages and actions the palette offers, by what the viewer's role allows (spec §3.3).
// A feature adds its line here, as it does in nav-items.ts. Hiding is a courtesy: every
// target page or action still checks its own switch on the server.

import {
  Building2,
  ClipboardCheck,
  ClipboardList,
  CalendarDays,
  CirclePlus,
  FileUp,
  MapPinOff,
  LifeBuoy,
  ListChecks,
  Moon,
  PackageX,
  PencilRuler,
  ShieldCheck,
  Sparkles,
  Sun,
  Tags,
  NotebookText,
  User,
  Zap,
  type LucideIcon,
} from "lucide-react";

import { NAV_ITEMS } from "@/components/shell/nav-items";
import { can, type Holder } from "@/lib/access/can";
import type { Switch } from "@/lib/access/switches";
import type { GroupableStore } from "@/lib/store-groups";
import type { Theme } from "@/lib/theme";

import { storeSwitchCommands } from "./store-commands";
import type {
  PaletteIndex,
  PaletteItem,
  PaletteProducts,
  Target,
} from "./types";

type Command = Extract<PaletteItem, { kind: "page" | "action" }>;

const NAV_KEYWORDS: Record<string, string> = {
  "/store": "people team staff employees invite settings",
  "/layout": "map floor",
};

export function commandsFor(
  holder: Holder,
  stores: readonly GroupableStore[],
  activeStoreId: string,
  theme: Theme,
  isPlatformAdmin = false,
  hasCompany = false,
  // A company store's definitions are the company's: without company.catalog there is nothing to add or edit here.
  definitionsLocked = false,
  // SCHEDULE_APP_URL (0.8.4b): the standalone schedule app, opened in its own origin. Absent when unset.
  scheduleAppUrl: string | null = null,
  // company.catalog (0.8.6): the company catalog's Import products, for a company store or a company-only person.
  companyCatalog = false,
): PaletteItem[] {
  const out: Command[] = [];
  const add = (
    kind: Command["kind"],
    id: string,
    label: string,
    icon: LucideIcon,
    target: Target,
    keywords = "",
    needs: Switch | null = null,
  ) => {
    if (needs === null || can(holder, needs))
      out.push({ kind, id: `${kind}:${id}`, label, keywords, icon, target });
  };
  const page = (href: string, label: string, icon: LucideIcon, keywords = "") =>
    add("page", href, label, icon, { href }, keywords, "view");
  const action = (
    href: string,
    label: string,
    icon: LucideIcon,
    keywords: string,
    needs: Switch | null,
  ) => add("action", href, label, icon, { href }, keywords, needs);

  for (const n of NAV_ITEMS)
    page(n.href, n.label, n.icon, NAV_KEYWORDS[n.href]);
  page("/account", "Account", User, "password profile sign in");
  page(
    "/account#two-factor",
    "Two-step sign-in",
    ShieldCheck,
    "two-factor 2fa authenticator backup codes passkey security",
  );
  page("/help", "Help", LifeBuoy, "ask liminal bloom support contact reply");
  if (hasCompany) {
    add("page", "/company", "Company", Building2, { href: "/company" }, "regions stores region company people");
    if (activeStoreId !== "") add("page", "/company/roles", "Company roles", Building2, { href: "/company/roles" }, "company-wide roles shared every store ladder");
  }
  if (isPlatformAdmin)
    add(
      "page",
      "/admin",
      "Liminal Bloom admin",
      ShieldCheck,
      { href: "/admin" },
      "platform admin help queue stores people",
    );
  page(
    "/products?place=unplaced",
    "Products not placed",
    MapPinOff,
    "unplaced missing",
  );
  page(
    "/products?status=sold_out",
    "Sold out products",
    PackageX,
    "out of stock",
  );

  // 0.8.1: Tasks (no nav tab; the Hub and the palette are the entries). No Start or Complete here: one stray Enter must not change data.
  page("/tasks", "Tasks", ClipboardList, "todo work assigned due my");
  page("/tasks?view=everyone&status=overdue", "Overdue tasks", ClipboardList, "late behind");
  // 0.8.2: the VM schedule (no nav tab; the Hub card and the palette are the entries, spec §6.7).
  page("/schedule", "Schedule", CalendarDays, "vm time week day block shift plan");
  page("/schedule?view=day", "Today's VM schedule", CalendarDays, "today day");
  page("/my-day", "My Day", Sun, "today my vm blocks tasks shift");
  if (scheduleAppUrl) add("page", "schedule-app", "Personal schedules", CalendarDays, { external: scheduleAppUrl }, "personal plan my own schedule", "view");

  // 0.8.9: the setup list, for anyone who holds a step's switch (the page itself shows only their steps).
  if ((["layout.edit", "products.edit", "planograms.draft", "people.manage"] as const).some((sw) => can(holder, sw))) add("page", "/setup", "Set up the store", ListChecks, { href: "/setup" }, "setup start new store walkthrough steps checklist skip");

  // 0.7.5: the publishers review queue, on the Planograms page.
  add("page", "/planograms#review", "Waiting for review", ClipboardCheck, { href: "/planograms#review" }, "review queue drafts sent publish", "planograms.publish");

  if (!definitionsLocked) {
    action(
      "/products/new",
      "Add product",
      CirclePlus,
      "new create",
      "products.edit",
    );
    action(
      "/products/categories",
      "Categories",
      Tags,
      "sizes space",
      "products.edit",
    );
  }
  // 0.8.6: Import products. A standalone store imports into its own catalog; a company store into the company's. A company-only person has no store to start from, so the page redirects them away and no command is offered.
  const inCompanyStore = stores.find((s) => s.id === activeStoreId)?.companyId != null;
  const IMPORT_WORDS = "spreadsheet csv excel xlsx upload bulk add";
  if (!inCompanyStore && !definitionsLocked) action("/products/import", "Import products", FileUp, IMPORT_WORDS, "products.edit");
  if (companyCatalog && inCompanyStore) add("action", "/company/catalog/import", "Import products", FileUp, { href: "/company/catalog/import" }, IMPORT_WORDS);
  action("/tasks/new", "New task", CirclePlus, "create assign add", "tasks.manage");
  action(
    "/products/stock-log",
    "Weekly stock log",
    NotebookText,
    "upload stock on hand sold weekly log inventory",
    "stock.report",
  );
  action(
    "/layout/edit",
    "Edit the store map",
    PencilRuler,
    "layout draw fixtures",
    "layout.edit",
  );
  // 0.8.7: the AI connection card on the Store page (ai.connect).
  add("page", "/store#ai", "AI connection", Sparkles, { href: "/store#ai" }, "ai anthropic claude key model usage limit connect", "ai.connect");
  action(
    "/store/roles",
    "Roles and permissions",
    ShieldCheck,
    "switches access",
    "roles.manage",
  );
  const toDark = theme === "light";
  add(
    "action",
    "theme",
    toDark ? "Switch to dark theme" : "Switch to light theme",
    toDark ? Moon : Sun,
    { theme: true },
    "mode appearance",
  );
  out.push(...storeSwitchCommands(stores, activeStoreId));
  action("/create-store", "Create a store", CirclePlus, "new store", null);
  return out;
}

export { adjustCommands } from "./adjust-commands";
