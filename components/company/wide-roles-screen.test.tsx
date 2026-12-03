// The company-wide roles screen (spec 0.7.1d 5.1, 5.3, 7): the store editor's parts on the company's ladder.

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const wide = vi.hoisted(() => ({
  addWideRoleAction: vi.fn(),
  renameWideRoleAction: vi.fn(),
  setWideTwoFactorAction: vi.fn(),
  saveWideSwitchesAction: vi.fn(),
  moveWideRoleAction: vi.fn(),
  wideDeleteCountsAction: vi.fn(),
  deleteWideRoleAction: vi.fn(),
}));
vi.mock("@/app/(app)/company/roles/actions", () => wide);
vi.mock("@/app/(app)/store/roles/actions", () => ({}));
const routerMock = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => routerMock }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import { SWITCHES, type Switch } from "@/lib/access/switches";
import { wideView } from "@/lib/companies/wide-roles-rows";

import { WideRolesScreen } from "./wide-roles-screen";

const def = (id: string, name: string, rank: number, switches: Switch[]) => ({ id, name, rank, version: 2, switches, requiresTwoFactor: false });
// Educator sits between VM Worker and Sales Associate, Greeter below Sales Associate: both nest.
const DEFS = [def("w1", "Educator", 450, ["view", "products.stock", "products.sale"]), def("w2", "Greeter", 550, ["view"])];
const STORES = ["Pioneer Place", "Mill Street"];

const screenFor = (canEdit: boolean) => {
  const view = { ...wideView(DEFS, canEdit, canEdit ? [...SWITCHES] : [], canEdit ? STORES : []), viewerIsCompany: true, activity: [{ id: "e1", text: "Ana added the company-wide role Educator", at: "2026-11-29T12:00:00Z" }] };
  render(<WideRolesScreen view={view} />);
};
// The company screen shows a fold per role at every width, no matrix; a role's permissions are behind its fold.
const fold = (role: string) => within(document.querySelector(`[data-role-fold="${role}"]`) as HTMLElement);
const unfold = async (user: ReturnType<typeof userEvent.setup>, role: string) => {
  const header = fold(role).getByRole("button", { expanded: false });
  await user.click(header);
  return fold(role);
};

beforeEach(() => vi.clearAllMocks());

describe("WideRolesScreen", () => {
  it("shows the ladder with built-in rows inert: 'Each store's own', no switches, no menu", async () => {
    const user = userEvent.setup();
    screenFor(true);
    expect(screen.queryByRole("region", { name: "Permissions by role" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1, name: "Company-wide roles" })).toBeInTheDocument();
    expect(fold("Store Manager").getByText("Each store's own")).toBeInTheDocument();
    expect(fold("Store Manager").queryAllByRole("checkbox")).toHaveLength(0);
    expect(fold("Store Manager").queryAllByRole("button")).toHaveLength(0);
    const educator = await unfold(user, "Educator");
    expect(educator.getByRole("button", { name: "Delete Educator" })).toBeInTheDocument();
    expect(educator.getByRole("checkbox", { name: "Run sales for Educator" })).toBeEnabled();
    expect(screen.getByText("Ana added the company-wide role Educator")).toBeInTheDocument();
  });

  it("is read-only for a regional manager: no Add role, no menus, every cell off", async () => {
    const user = userEvent.setup();
    screenFor(false);
    expect(screen.queryByRole("button", { name: "Add role" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^(Delete|Rename|Move up|Move down) / })).toBeNull();
    expect((await unfold(user, "Educator")).getByRole("checkbox", { name: "Run sales for Educator" })).toBeDisabled();
  });

  it("offers Below every ladder role in Add role, starting at Below Sales Associate, and sends the ladder id", async () => {
    const user = userEvent.setup();
    wide.addWideRoleAction.mockResolvedValue({ status: "added", id: "w9", name: "Coach", stores: 2 });
    screenFor(true);
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const dialog = within(screen.getByRole("dialog", { name: "New role" }));
    const place = dialog.getByLabelText("Place it") as HTMLSelectElement;
    expect([...place.options].map((o) => o.text)).toEqual(["Below Store Manager", "Below Assistant Manager", "Below Visual Merchandising Manager", "Below Visual Merchandising Worker", "Below Educator", "Below Sales Associate", "Below Greeter"]);
    expect(place.selectedOptions[0].text).toBe("Below Sales Associate");
    await user.type(dialog.getByLabelText("Name"), "Coach");
    await user.click(dialog.getByRole("button", { name: "Add role" }));
    expect(wide.addWideRoleAction).toHaveBeenCalledWith("Coach", "builtin:sales_associate", ["view"]);
  });

  it("names the store when a name is taken there or a store's roles break nesting", async () => {
    const user = userEvent.setup();
    wide.addWideRoleAction.mockResolvedValue({ status: "taken", store: "Mill Street" });
    screenFor(true);
    await user.click(screen.getByRole("button", { name: "Add role" }));
    const dialog = within(screen.getByRole("dialog", { name: "New role" }));
    await user.type(dialog.getByLabelText("Name"), "Coach");
    await user.click(dialog.getByRole("button", { name: "Add role" }));
    expect(await dialog.findByText("Mill Street already has a role called Coach. Rename it there first, or pick another name.")).toBeInTheDocument();
    wide.addWideRoleAction.mockResolvedValue({ status: "full" });
    await user.click(dialog.getByRole("button", { name: "Add role" }));
    expect(await dialog.findByText("A company can have 20 company-wide roles.")).toBeInTheDocument();
  });

  it("adds 'In all 2 stores.' to the review of a permission change and saves it for the role", async () => {
    const user = userEvent.setup();
    wide.saveWideSwitchesAction.mockResolvedValue({ status: "saved", roles: 1, stores: 2 });
    screenFor(true);
    await user.click((await unfold(user, "Educator")).getByRole("checkbox", { name: "Draft planograms for Educator" }));
    await user.click(screen.getByRole("button", { name: "Review and save" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("In all 2 stores.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save changes" }));
    expect(wide.saveWideSwitchesAction).toHaveBeenCalledWith([{ roleId: "w1", version: 2, switches: expect.arrayContaining(["view", "products.stock", "products.sale", "planograms.draft"]) }]);
  });

  it("sends the neighbour exactly as shown when a role moves", async () => {
    const user = userEvent.setup();
    wide.moveWideRoleAction.mockResolvedValue({ status: "moved", name: "Greeter", past: "Sales Associate", direction: "up", stores: 2 });
    screenFor(true);
    await user.click((await unfold(user, "Greeter")).getByRole("button", { name: "Move up Greeter" }));
    expect(wide.moveWideRoleAction).toHaveBeenCalledWith("w2", "up", "builtin:sales_associate");
  });

  it("deletes with the people counted per store and moved to a ladder role, pinned to the total", async () => {
    const user = userEvent.setup();
    wide.wideDeleteCountsAction.mockResolvedValue({
      stores: [
        { id: "s1", name: "Pioneer Place", people: 2, invitations: 0 },
        { id: "s2", name: "Mill Street", people: 1, invitations: 1 },
      ],
      people: 3,
      invitations: 1,
      total: 4,
    });
    wide.deleteWideRoleAction.mockResolvedValue({ status: "deleted", name: "Educator", people: 3, invitations: 1, stores: 2, movedTo: "Sales Associate" });
    screenFor(true);
    await user.click((await unfold(user, "Educator")).getByRole("button", { name: "Delete Educator" }));
    const dialog = within(screen.getByRole("dialog", { name: "Delete Educator?" }));
    expect(await dialog.findByText("Pioneer Place · 2")).toBeInTheDocument();
    expect(dialog.getByText("Mill Street · 1, 1 waiting invitation")).toBeInTheDocument();
    const target = dialog.getByLabelText("Move them to") as HTMLSelectElement;
    expect([...target.options].map((o) => o.text)).toContain("Sales Associate (each store's own)");
    expect([...target.options].map((o) => o.text)).not.toContain("Educator");
    await user.selectOptions(target, "Sales Associate (each store's own)");
    await user.click(dialog.getByRole("button", { name: /and delete$/ }));
    await waitFor(() => expect(wide.deleteWideRoleAction).toHaveBeenCalledWith("w1", "builtin:sales_associate", 4));
  });

  it("says why the count could not be read instead of counting forever, and keeps Delete off", async () => {
    const user = userEvent.setup();
    wide.wideDeleteCountsAction.mockResolvedValue({ status: "forbidden" });
    screenFor(true);
    await user.click((await unfold(user, "Educator")).getByRole("button", { name: "Delete Educator" }));
    const dialog = within(screen.getByRole("dialog", { name: "Delete Educator?" }));
    expect(await dialog.findByText("Your role can't do this anymore.")).toBeInTheDocument();
    expect(dialog.queryByText("Counting who holds it…")).toBeNull();
    expect(dialog.getByRole("button", { name: "Delete role" })).toBeDisabled();
  });
});
