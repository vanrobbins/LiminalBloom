// 0.7.3 C6: a company store's Products screen: Whole catalog, Carry, Carry all shown, the empty state.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ runSearch: vi.fn() }));
const carryActions = vi.hoisted(() => ({ carry: vi.fn(), carryAllShown: vi.fn() }));
const mediaQuery = vi.hoisted(() => ({ PHONE_QUERY: "(max-width: 767px)", useMediaQuery: vi.fn((query: string) => (void query, false)) }));
vi.mock("@/app/(app)/products/search-actions", () => actions);
vi.mock("@/app/(app)/products/carry-actions", () => carryActions);
vi.mock("@/components/store-map/use-media-query", () => mediaQuery);
vi.mock("./location-details", () => ({ LocationDetails: () => <p>Where it is</p> }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => "/products" }));
vi.mock("@/app/(app)/products/actions", () => ({ removeProduct: vi.fn() }));

import { EVERYTHING } from "@/lib/access/test-guard";
import { EMPTY_LAYOUT } from "@/lib/layout/types";
import type { SearchResult } from "@/lib/products/queries";
import { searchInput } from "@/lib/products/schemas";

import { SearchScreen } from "./search-screen";

const product = (id: string, name: string, overrides?: Partial<SearchResult>): SearchResult => ({
  id, name, styleNumber: `${id}-01`, brand: null, color: "Black", sizeRange: "", status: "in_stock",
  version: 1, statusVersion: 1, categoryId: "c", categoryName: "Pants", imageKey: null, sizeIsOwn: false, swatch: null, texture: "solid", locations: [],
  ...overrides,
});
const carried = product("p1", "High-Rise Pant");
const loose = product("p2", "Pocket Tee", { carried: false, statusVersion: 0 });
const catalog = { company: "Acme", canEditCatalog: false, colors: ["Black"], brands: [] };

beforeEach(() => {
  vi.clearAllMocks();
  mediaQuery.useMediaQuery.mockReturnValue(false);
  window.history.replaceState(null, "", "/products");
});

const show = (props?: Partial<Parameters<typeof SearchScreen>[0]>) =>
  render(
    <SearchScreen member={EVERYTHING} initial={searchInput.parse({ wholeCatalog: true })} initialResults={[carried, loose]} categories={[]} colors={[]} catalog={catalog} layout={EMPTY_LAYOUT} {...props} />,
  );

describe("Whole catalog in a company store", () => {
  it("mutes a product the store does not carry and says so", () => {
    show();
    const card = screen.getByRole("button", { name: /^Pocket Tee/ });
    expect(card).toHaveTextContent("Not carried here");
    expect(screen.getByRole("button", { name: /^High-Rise Pant/ })).not.toHaveTextContent("Not carried here");
  });

  it("offers Carry and Carry all shown with products.edit, and carrying one reads the list again", async () => {
    actions.runSearch.mockResolvedValue({ results: [carried, { ...loose, carried: true }], total: 2 });
    carryActions.carry.mockResolvedValue({ status: "saved" });
    show();
    expect(screen.getByRole("button", { name: "Carry all shown" })).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Carry Pocket Tee" }));
    expect(carryActions.carry).toHaveBeenCalledWith("p2");
    await waitFor(() => expect(actions.runSearch).toHaveBeenCalled());
  });

  it("has no Carry without products.edit", () => {
    show({ member: { switches: ["view"] } });
    expect(screen.queryByRole("button", { name: "Carry Pocket Tee" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Carry all shown" })).toBeNull();
  });

  it("shows the refusal when Carry all shown is over the cap", async () => {
    carryActions.carryAllShown.mockResolvedValue({ status: "too-many", message: "That is more than 500 products. Narrow the filter and try again." });
    show();
    await userEvent.setup().click(screen.getByRole("button", { name: "Carry all shown" }));
    expect(carryActions.carryAllShown).toHaveBeenCalledWith(["p2"]);
    expect(await screen.findByRole("alert")).toHaveTextContent("That is more than 500 products. Narrow the filter and try again.");
  });

  it("has no Whole catalog filter or Carry in a standalone store", async () => {
    show({ catalog: null, initial: searchInput.parse({}), initialResults: [carried] });
    expect(screen.queryByRole("button", { name: /^Carry/ })).toBeNull();
    await userEvent.setup().click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByRole("checkbox", { name: "Whole catalog" })).toBeNull();
  });
});

describe("a company store with nothing carried", () => {
  it("offers Choose from the catalog, which turns Whole catalog on", async () => {
    actions.runSearch.mockResolvedValue({ results: [loose], total: 1 });
    show({ initial: searchInput.parse({}), initialResults: [], initialTotal: 0, isCatalogEmpty: true });
    expect(screen.getByText("This store doesn't carry any products yet.")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: "Choose from the catalog" }));
    await waitFor(() => expect(actions.runSearch).toHaveBeenCalledWith(expect.objectContaining({ wholeCatalog: true })));
  });
});

describe("the brand filter", () => {
  it("is not rendered with fewer than two brands, and is with two", async () => {
    const user = userEvent.setup();
    const { unmount } = show({ catalog: null, initial: searchInput.parse({}), brands: ["Nike"] });
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.queryByText("Brand")).toBeNull();
    unmount();
    show({ catalog: null, initial: searchInput.parse({}), brands: ["Adidas", "Nike"] });
    await user.click(screen.getByRole("button", { name: "Filters" }));
    expect(screen.getByRole("checkbox", { name: "Nike" })).toBeInTheDocument();
  });
});
