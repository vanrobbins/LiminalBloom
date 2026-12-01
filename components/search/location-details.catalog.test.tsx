// 0.7.3 C6: the product sheet of a company store: read-only details, Stop carrying's confirm, the store's own image.

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const carryActions = vi.hoisted(() => ({ carry: vi.fn(), stopCarryingPreview: vi.fn(), stopCarryingProduct: vi.fn() }));
vi.mock("@/app/(app)/products/status-actions", () => ({ changeStatus: vi.fn() }));
vi.mock("@/app/(app)/products/carry-actions", () => carryActions);
vi.mock("@/app/(app)/products/image-actions", () => ({ uploadStoreImage: vi.fn(), clearStoreImage: vi.fn() }));

import { EVERYTHING } from "@/lib/access/test-guard";
import { EMPTY_LAYOUT } from "@/lib/layout/types";
import type { SearchResult } from "@/lib/products/queries";

import { LocationDetails } from "./location-details";

const result: SearchResult = {
  id: "p1", name: "High-Rise Pant", styleNumber: "HRP-01", brand: null, color: "Black", sizeRange: "", status: "in_stock",
  version: 1, statusVersion: 1, categoryId: "c", categoryName: "Pants", imageKey: null, sizeIsOwn: false, swatch: null, texture: "solid", locations: [],
};

beforeEach(() => vi.clearAllMocks());

const show = (extra?: Partial<React.ComponentProps<typeof LocationDetails>>) =>
  render(<LocationDetails member={EVERYTHING} result={result} layout={EMPTY_LAYOUT} onChanged={() => {}} catalog={{ company: "Acme", canEditCatalog: false }} {...extra} />);

describe("a company store's product sheet", () => {
  it("reads Set by {company} without company.catalog, and not with it", () => {
    const { unmount } = show();
    expect(screen.getByText("Set by Acme")).toBeInTheDocument();
    unmount();
    show({ catalog: { company: "Acme", canEditCatalog: true } });
    expect(screen.queryByText("Set by Acme")).toBeNull();
  });

  it("says nothing of a company in a standalone store", () => {
    show({ catalog: null });
    expect(screen.queryByText(/Set by/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop carrying" })).toBeNull();
    expect(screen.queryByLabelText("Use our own image")).toBeNull();
  });

  it("names what Stop carrying removes, and who still assigns it", async () => {
    carryActions.stopCarryingPreview.mockResolvedValue({ status: "ok", planograms: 2, locations: 1, assignedBy: "Acme" });
    carryActions.stopCarryingProduct.mockResolvedValue({ status: "saved", assignedBy: "Acme" });
    const onCarryChanged = vi.fn();
    show({ onCarryChanged });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Stop carrying" }));
    const dialog = await screen.findByRole("dialog", { name: "Stop carrying High-Rise Pant?" });
    expect(await within(dialog).findByText(/Removes it from 2 planograms and 1 location in this store\./)).toBeInTheDocument();
    expect(within(dialog).getByText(/Assigned by Acme/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Stop carrying" }));
    expect(carryActions.stopCarryingProduct).toHaveBeenCalledWith("p1");
    expect(onCarryChanged).toHaveBeenCalled();
  });

  it("leaves out Assigned by when nothing assigns it", async () => {
    carryActions.stopCarryingPreview.mockResolvedValue({ status: "ok", planograms: 0, locations: 0, assignedBy: null });
    show();
    await userEvent.setup().click(screen.getByRole("button", { name: "Stop carrying" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/isn't placed anywhere in this store/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/Assigned by/)).toBeNull();
  });

  it("offers the store's own image with products.edit, and Use the company image only once it has one", () => {
    const { unmount } = show();
    expect(screen.getByLabelText("Use our own image")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Use the company image" })).toBeNull();
    unmount();
    show({ result: { ...result, imageIsOwn: true, imageKey: "p1-abc.png" } });
    expect(screen.getByRole("button", { name: "Use the company image" })).toBeInTheDocument();
  });

  it("has no carry or image controls without products.edit", () => {
    show({ member: { switches: ["view"] } });
    expect(screen.queryByRole("button", { name: "Stop carrying" })).toBeNull();
    expect(screen.queryByLabelText("Use our own image")).toBeNull();
  });

  it("an uncarried product says so, with Carry for those who may", () => {
    show({ result: { ...result, carried: false } });
    expect(screen.getByText("Not carried here")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Carry" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Stop carrying" })).toBeNull();
  });
});
