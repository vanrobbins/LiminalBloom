// 0.7.3 C7: /company/catalog's list and sheet. Each row says how many stores carry it ("N of M stores", and for a
// regional manager "in {region}"); with company.catalog there is Add, Categories and Edit; with company.assign there
// are the Assign controls, and a regional manager is offered their own region only.

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({
  searchCatalogAction: vi.fn(),
  assignmentsOfAction: vi.fn(),
  assignProductsAction: vi.fn(),
  assignFilteredAction: vi.fn(),
  unassignProductAction: vi.fn(),
}));
const mediaQuery = vi.hoisted(() => ({ PHONE_QUERY: "(max-width: 767px)", useMediaQuery: vi.fn((query: string) => (void query, false)) }));
vi.mock("@/app/(app)/company/catalog/actions", () => actions);
vi.mock("@/app/(app)/company/catalog/read-actions", () => actions);
vi.mock("@/app/(app)/company/catalog/edit-actions", () => ({
  saveCatalogProduct: vi.fn(), uploadCatalogProductImage: vi.fn(), removeCatalogProduct: vi.fn(), addCatalogCategory: vi.fn(),
  saveCatalogCategory: vi.fn(), removeCatalogCategory: vi.fn(), forceDeleteCatalogPreview: vi.fn(), forceRemoveCatalogProduct: vi.fn(),
}));
vi.mock("@/components/store-map/use-media-query", () => mediaQuery);
vi.mock("@/components/shell/page-header", () => ({ PageHeader: ({ title, actions: a }: { title: string; actions?: React.ReactNode }) => <header><h1>{title}</h1>{a}</header> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/company/catalog" }));

import type { CatalogResult } from "@/lib/catalog/queries";
import { searchInput } from "@/lib/products/schemas";

import { CatalogScreen } from "./catalog-screen";

const tee: CatalogResult = {
  id: "p1", name: "Pocket Tee", styleNumber: "T-1", brand: "Nike", color: "Black", sizeRange: "", sizeIsOwn: false, swatch: null, texture: "solid",
  version: 1, categoryId: "c", categoryName: "Tops", imageKey: null, carriedIn: 3,
};
const jean: CatalogResult = { ...tee, id: "p2", name: "Straight Jean", styleNumber: "J-1", carriedIn: 0 };
const REGIONS = [{ id: "r1", name: "North" }, { id: "r2", name: "South" }];

const show = (props: Partial<Parameters<typeof CatalogScreen>[0]> = {}) =>
  render(
    <CatalogScreen
      initial={searchInput.parse({})} initialResults={[tee, jean]} initialTotal={2} storeCount={12} regionName={null}
      categories={[{ id: "c", name: "Tops" }]} colors={["Black"]} brands={["Nike", "Adidas"]} canEdit={false} assign={null} isCatalogEmpty={false}
      {...props}
    />,
  );

beforeEach(() => {
  vi.clearAllMocks();
  mediaQuery.useMediaQuery.mockReturnValue(false);
  actions.assignmentsOfAction.mockResolvedValue({ status: "ok", rows: [] });
  window.history.replaceState(null, "", "/company/catalog");
});

describe("the list", () => {
  it("says how many of the company's stores carry each product", () => {
    show();
    expect(screen.getByRole("button", { name: /^Pocket Tee/ })).toHaveTextContent("Carried in 3 of 12 stores");
    expect(screen.getByRole("button", { name: /^Straight Jean/ })).toHaveTextContent("Carried in 0 of 12 stores");
  });

  it("says it out of the region for a regional manager", () => {
    show({ storeCount: 4, regionName: "North" });
    expect(screen.getByRole("button", { name: /^Pocket Tee/ })).toHaveTextContent("Carried in 3 of 4 stores in North");
  });

  it("offers the brand filter, and leaves out a store's Status and Where filters", async () => {
    show();
    await userEvent.setup().click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("group", { name: /Brand/ })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Status/ })).toBeNull();
    expect(screen.queryByRole("group", { name: /Where/ })).toBeNull();
  });

  it("is read-only without company.catalog and company.assign: no Add, Categories, menus or Assign", async () => {
    show();
    expect(screen.queryByRole("link", { name: "Add product" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Categories" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Import products" })).toBeNull();
    expect(screen.queryByRole("button", { name: /More for/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Assign all shown" })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    expect(screen.getByText("Carried in 3 of 12 stores", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit product" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Force delete" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Assign" })).toBeNull();
  });
});

describe("with company.catalog", () => {
  it("shows Add product, Categories and a menu on each row, and Edit, Delete and Force delete in the sheet", async () => {
    // From 1024 px a card has its ⋯ menu.
    mediaQuery.useMediaQuery.mockImplementation((query: string) => query.includes("1024"));
    show({ canEdit: true });
    expect(screen.getByRole("link", { name: "Add product" })).toHaveAttribute("href", "/company/catalog/new");
    expect(screen.getByRole("link", { name: "Categories" })).toHaveAttribute("href", "/company/catalog/categories");
    expect(screen.getByRole("link", { name: "Import products" })).toHaveAttribute("href", "/company/catalog/import");
    expect(screen.getByRole("button", { name: "More for Pocket Tee" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    expect(screen.getByRole("link", { name: "Edit product" })).toHaveAttribute("href", "/company/catalog/p1");
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Force delete" })).toBeInTheDocument();
  });
});

describe("with company.assign", () => {
  it("offers 'All stores' and every region, and assigns the product from its sheet", async () => {
    actions.assignProductsAction.mockResolvedValue({ status: "assigned", assigned: 1 });
    show({ assign: { canAssignAll: true, regions: REGIONS } });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    const select = await screen.findByLabelText("Assign to");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["All stores", "North", "South"]);
    await user.selectOptions(select, "r2");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(actions.assignProductsAction).toHaveBeenCalledWith(["p1"], { kind: "region", regionId: "r2" });
    expect(await screen.findByText("Assigned to South.")).toBeInTheDocument();
  });

  it("offers volume groups and climates for the owner, and assigns by them", async () => {
    actions.assignProductsAction.mockResolvedValue({ status: "assigned", assigned: 1 });
    show({ assign: { canAssignAll: true, regions: REGIONS, volumes: [{ id: "g1", name: "High" }], climates: ["cold", "hot"] } });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    const select = await screen.findByLabelText("Assign to");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["All stores", "North", "South", "Volume: High", "Climate: Cold", "Climate: Hot"]);
    await user.selectOptions(select, "volume:g1");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(actions.assignProductsAction).toHaveBeenCalledWith(["p1"], { kind: "volume", volumeGroupId: "g1" });
    await user.selectOptions(select, "climate:cold");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(actions.assignProductsAction).toHaveBeenLastCalledWith(["p1"], { kind: "climate", climate: "cold" });
  });

  it("offers no climate when no store has one", async () => {
    show({ assign: { canAssignAll: true, regions: REGIONS, volumes: [], climates: [] } });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    const select = await screen.findByLabelText("Assign to");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["All stores", "North", "South"]);
  });

  it("names volume and climate assignments in the list", async () => {
    actions.assignmentsOfAction.mockResolvedValue({ status: "ok", rows: [{ kind: "volume", groupId: "g1", groupName: "High" }, { kind: "climate", groupId: "cold", groupName: null }] });
    show({ assign: { canAssignAll: true, regions: REGIONS } });
    await userEvent.setup().click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    expect(await screen.findByText("Volume: High")).toBeInTheDocument();
    expect(screen.getByText("Climate: Cold")).toBeInTheDocument();
  });

  it("gives a regional manager their own region only, preselected, with no 'All stores'", async () => {
    show({ assign: { canAssignAll: false, regions: [REGIONS[0]] }, storeCount: 4, regionName: "North" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    const select = (await screen.findByLabelText("Assign to")) as HTMLSelectElement;
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual(["North"]);
    expect(select.value).toBe("r1");
    await user.click(screen.getByRole("button", { name: "Assign" }));
    expect(actions.assignProductsAction).toHaveBeenCalledWith(["p1"], { kind: "region", regionId: "r1" });
  });

  it("lists the assignments with Un-assign, and shows the report of stores that keep it", async () => {
    actions.assignmentsOfAction.mockResolvedValue({ status: "ok", rows: [{ kind: "all", groupId: null, groupName: null }, { kind: "region", groupId: "r1", groupName: "North" }] });
    actions.unassignProductAction.mockResolvedValue({ status: "unassigned", removed: 2, stillCarried: 1, message: "Still carried in 1 store where it's placed or has stock." });
    show({ assign: { canAssignAll: true, regions: REGIONS } });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    await user.click(await screen.findByRole("button", { name: "Un-assign Pocket Tee from North" }));
    expect(actions.unassignProductAction).toHaveBeenCalledWith("p1", { kind: "region", regionId: "r1" });
    expect(await screen.findByText("Still carried in 1 store where it's placed or has stock.")).toBeInTheDocument();
  });

  it("a regional manager can un-assign their own region's row but not 'All stores'", async () => {
    actions.assignmentsOfAction.mockResolvedValue({ status: "ok", rows: [{ kind: "all", groupId: null, groupName: null }, { kind: "region", groupId: "r1", groupName: "North" }] });
    show({ assign: { canAssignAll: false, regions: [REGIONS[0]] }, regionName: "North" });
    await userEvent.setup().click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    await screen.findByText("All stores");
    expect(screen.getByRole("button", { name: "Un-assign Pocket Tee from North" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Un-assign Pocket Tee from All stores" })).toBeNull();
  });

  it("without company.assign the assignments are listed read-only", async () => {
    actions.assignmentsOfAction.mockResolvedValue({ status: "ok", rows: [{ kind: "region", groupId: "r1", groupName: "North" }] });
    show();
    await userEvent.setup().click(screen.getByRole("button", { name: /^Pocket Tee/ }));
    expect(await screen.findByText("North")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Un-assign/ })).toBeNull();
    expect(screen.queryByLabelText("Assign to")).toBeNull();
  });
});

describe("Assign all shown", () => {
  it("sends the filter, not ids, and closes on success", async () => {
    actions.assignFilteredAction.mockResolvedValue({ status: "assigned", assigned: 2 });
    actions.searchCatalogAction.mockResolvedValue({ results: [tee, jean], total: 2, storeCount: 12 });
    show({ assign: { canAssignAll: true, regions: REGIONS } });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Assign all shown" }));
    await user.click(screen.getByRole("button", { name: "Assign 2 products to All stores" }));
    expect(actions.assignFilteredAction).toHaveBeenCalledWith(expect.objectContaining({ q: "", categoryIds: [] }), { kind: "all" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("shows the cap's message in the dialog when the filter matches too many", async () => {
    actions.assignFilteredAction.mockResolvedValue({ status: "too-many", max: 500, message: "That is more than 500 products. Narrow the filter and try again." });
    show({ assign: { canAssignAll: true, regions: REGIONS } });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Assign all shown" }));
    await user.click(screen.getByRole("button", { name: /^Assign 2 products/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That is more than 500 products. Narrow the filter and try again.");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("is not offered without company.assign", () => {
    show();
    expect(screen.queryByRole("button", { name: "Assign all shown" })).toBeNull();
  });
});
