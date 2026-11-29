import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ saveSwitchesAction: vi.fn(), moveRoleAction: vi.fn(), renameRoleAction: vi.fn(), resetRoleAction: vi.fn(), deleteRoleAction: vi.fn(), createRoleAction: vi.fn() }));
vi.mock("@/app/(app)/store/roles/actions", () => actions);
const routerMock = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => routerMock }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import { RolesScreen } from "./roles-screen";
import { customRole, storeManagerView, viewFor } from "./test-view";

beforeEach(() => vi.clearAllMocks());

// A company-wide copy, as the store sees it, below the Store Manager's own row.
const copy = { ...customRole("Educator", 450, ["view", "products.sale"]), company: "Acme" };
const table = () => within(screen.getByRole("region", { name: "Permissions by role" }));
const fold = () => document.querySelector<HTMLElement>('[data-role-fold="Educator"]')!;

describe("a company-wide copy in the store editor", () => {
  it("shows the line under its name, as plain text for a store person", () => {
    render(<RolesScreen view={storeManagerView([copy])} />);
    expect(table().getByText("Set by Acme")).toBeInTheDocument();
    expect(table().queryByRole("link", { name: "Set by Acme" })).toBeNull();
  });

  it("links the line to /company/roles for a company person", () => {
    render(<RolesScreen view={{ ...storeManagerView([copy]), viewerIsCompany: true }} />);
    expect(table().getByRole("link", { name: "Set by Acme" })).toHaveAttribute("href", "/company/roles");
  });

  it("disables its cells, with the reason on the cell as title and description", () => {
    render(<RolesScreen view={storeManagerView([copy])} />);
    const box = table().getByRole("checkbox", { name: "Run sales for Educator" });
    expect(box).toBeDisabled();
    expect(box).toHaveAccessibleDescription("Acme sets this role.");
    expect(table().getByRole("checkbox", { name: "Run sales for Sales Associate" })).toBeEnabled();
  });

  it("has no row menu, so the actions can't be reached", () => {
    render(<RolesScreen view={storeManagerView([copy])} />);
    expect(table().queryByRole("button", { name: "More for Educator" })).toBeNull();
    expect(table().getByRole("button", { name: "More for Sales Associate" })).toBeInTheDocument();
  });

  it("shows the same line, link and disabled cells on the phone list", async () => {
    const user = userEvent.setup();
    render(<RolesScreen view={{ ...storeManagerView([copy]), viewerIsCompany: true }} />);
    await user.click(within(fold()).getByRole("button", { name: /Educator/ }));
    expect(within(fold()).getByRole("link", { name: "Set by Acme" })).toHaveAttribute("href", "/company/roles");
    expect(within(fold()).getByRole("checkbox", { name: "Run sales for Educator" })).toBeDisabled();
    // The "Set by" line says it once; the cells do not repeat "Acme sets this role."
    expect(within(fold()).queryAllByText(/Acme sets this role/)).toHaveLength(0);
    expect(within(fold()).queryByRole("button", { name: "Rename Educator" })).toBeNull();
  });

  it("lets a store's own custom role move past it, and the copy itself has no move", () => {
    const own = customRole("Greeter", 460, ["view"]);
    render(<RolesScreen view={storeManagerView([copy, own])} />);
    expect(table().getByRole("button", { name: "More for Greeter" })).toBeInTheDocument();
  });

  it("shows the same line to a viewer below the Store Manager", () => {
    render(<RolesScreen view={viewFor(400, "vm_worker", ["view"], [copy])} />);
    expect(table().getByText("Set by Acme")).toBeInTheDocument();
  });
});
