// 0.7.4 S4: the Volume section, the climate and volume dialogs, and what Regions and Stores rows show of them.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  add: vi.fn(),
  rename: vi.fn(),
  del: vi.fn(),
  impact: vi.fn(),
  setVolume: vi.fn(),
  setStoreClimate: vi.fn(),
  setRegionClimate: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: mocks.refresh }) }));
vi.mock("@/app/(app)/switch-store-actions", () => ({ switchStore: vi.fn() }));
vi.mock("@/app/(app)/company/actions", () => ({
  addVolumeGroupAction: mocks.add,
  renameVolumeGroupAction: mocks.rename,
  deleteVolumeGroupAction: mocks.del,
  volumeGroupImpactAction: mocks.impact,
  setStoreVolumeGroupAction: mocks.setVolume,
  setStoreClimateAction: mocks.setStoreClimate,
  setRegionClimateAction: mocks.setRegionClimate,
  addRegionAction: vi.fn(),
  renameRegionAction: vi.fn(),
  deleteRegionAction: vi.fn(),
  moveStoreAction: vi.fn(),
}));
vi.mock("@/app/(app)/company/store-actions", () => ({ addStoreAction: vi.fn() }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));

import type { StoreGroupRow, VolumeGroupRow } from "@/lib/companies/groups-read";
import type { CompanyStoreRow, RegionRow } from "@/lib/companies/queries";

import { RegionsSection } from "./regions-section";
import { StoresSection } from "./stores-section";
import { deleteImpactText } from "./volume-dialogs";
import { VolumeSection } from "./volume-section";

const GROUPS: VolumeGroupRow[] = [
  { id: "g1", name: "High", version: 2, stores: 3 },
  { id: "g2", name: "Low", version: 1, stores: 1 },
];
const REGIONS: RegionRow[] = [{ id: "r1", name: "West", version: 1, stores: 2, managers: 0 }];
const STORES: CompanyStoreRow[] = [
  { id: "s1", name: "Pioneer", regionId: "r1", regionName: "West", paused: false },
  { id: "s2", name: "Outlet", regionId: "r1", regionName: "West", paused: false },
];
const STORE_GROUPS: StoreGroupRow[] = [
  { storeId: "s1", name: "Pioneer", regionId: "r1", volumeGroupId: "g1", volumeGroupName: "High", climate: "cold", climateOverridden: false },
  { storeId: "s2", name: "Outlet", regionId: "r1", volumeGroupId: null, volumeGroupName: null, climate: "hot", climateOverridden: true },
];

beforeEach(() => vi.clearAllMocks());

describe("deleteImpactText", () => {
  it("says it in the spec's words, singular and plural", () => {
    expect(deleteImpactText("High", 3, 2)).toBe("3 stores lose their volume group. 2 product assignments to High are removed; stores keep what they carry.");
    expect(deleteImpactText("High", 1, 1)).toBe("1 store loses its volume group. 1 product assignment to High is removed; stores keep what they carry.");
  });
});

describe("VolumeSection", () => {
  it("lists the groups with store counts and offers Add, Rename and Delete with company.structure", async () => {
    render(<VolumeSection groups={GROUPS} canEdit />);
    expect(screen.getByText(/3 stores$/)).toBeInTheDocument();
    expect(screen.getByText(/1 store$/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add volume group" })).toBeEnabled();
    await userEvent.setup().click(screen.getByRole("button", { name: "More for High" }));
    expect(screen.getByRole("menuitem", { name: "Rename" })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toBeInTheDocument();
  });

  it("is read-only without company.structure", () => {
    render(<VolumeSection groups={GROUPS} canEdit={false} />);
    expect(screen.getByText("High")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add volume group" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
  });

  it("at the cap of 12 disables Add and says why", () => {
    const twelve = Array.from({ length: 12 }, (_, i) => ({ id: `g${i}`, name: `G${i}`, version: 1, stores: 0 }));
    render(<VolumeSection groups={twelve} canEdit />);
    expect(screen.getByRole("button", { name: "Add volume group" })).toBeDisabled();
    expect(screen.getByText(/up to 12 volume groups/)).toBeInTheDocument();
  });

  it("adds a group by name", async () => {
    mocks.add.mockResolvedValue({ status: "saved", message: "Saved" });
    const user = userEvent.setup();
    render(<VolumeSection groups={[]} canEdit />);
    await user.click(screen.getByRole("button", { name: "Add volume group" }));
    await user.type(screen.getByLabelText("Name"), "Mid");
    await user.click(screen.getAllByRole("button", { name: "Add volume group" }).at(-1)!);
    expect(mocks.add).toHaveBeenCalledWith("Mid");
    expect(mocks.refresh).toHaveBeenCalled();
  });

  it("renames with the version and name it saw", async () => {
    mocks.rename.mockResolvedValue({ status: "saved", message: "Saved" });
    const user = userEvent.setup();
    render(<VolumeSection groups={GROUPS} canEdit />);
    await user.click(screen.getByRole("button", { name: "More for High" }));
    await user.click(screen.getByRole("menuitem", { name: "Rename" }));
    const field = screen.getByLabelText("Name");
    await user.clear(field);
    await user.type(field, "Top");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    expect(mocks.rename).toHaveBeenCalledWith("g1", "Top", "High", 2);
  });

  it("delete names what it clears before it is confirmed", async () => {
    mocks.impact.mockResolvedValue({ status: "ok", stores: 3, products: 2 });
    mocks.del.mockResolvedValue({ status: "saved", message: "Saved" });
    const user = userEvent.setup();
    render(<VolumeSection groups={GROUPS} canEdit />);
    await user.click(screen.getByRole("button", { name: "More for High" }));
    await user.click(screen.getByRole("menuitem", { name: "Delete" }));
    expect(await screen.findByText("3 stores lose their volume group. 2 product assignments to High are removed; stores keep what they carry.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete volume group" }));
    expect(mocks.del).toHaveBeenCalledWith("g1");
  });
});

describe("RegionsSection climate", () => {
  it("shows each region's climate and 'Set climate' sends the choice", async () => {
    mocks.setRegionClimate.mockResolvedValue({ status: "saved", message: "Saved" });
    const user = userEvent.setup();
    render(<RegionsSection regions={REGIONS} canEdit climates={{ r1: null }} />);
    expect(screen.getByText(/Climate: None/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "More for West" }));
    await user.click(screen.getByRole("menuitem", { name: "Set climate" }));
    await user.selectOptions(screen.getByLabelText("Climate"), "cold");
    await user.click(screen.getByRole("button", { name: "Save climate" }));
    expect(mocks.setRegionClimate).toHaveBeenCalledWith("r1", "cold");
  });

  it("shows the climate but no menu without company.structure", () => {
    render(<RegionsSection regions={REGIONS} canEdit={false} climates={{ r1: "hot" }} />);
    expect(screen.getByText(/Climate: Hot/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
  });
});

describe("StoresSection volume and climate", () => {
  const props = { stores: STORES, regions: REGIONS, activeStoreId: null, storeGroups: STORE_GROUPS, volumes: GROUPS };

  it("shows Volume and where the climate comes from, read-only without company.structure", () => {
    render(<StoresSection {...props} canEdit={false} />);
    expect(screen.getByText(/Volume: High · Climate: Cold \(from West\)/)).toBeInTheDocument();
    expect(screen.getByText(/Volume: None · Climate: Hot \(set for this store\)/)).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: "Set volume" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^More for/ })).toBeNull();
  });

  it("'Set volume' sends the store and group; 'Set climate' offers Same as region and sends null for it", async () => {
    mocks.setVolume.mockResolvedValue({ status: "saved", message: "Saved" });
    mocks.setStoreClimate.mockResolvedValue({ status: "saved", message: "Saved" });
    const user = userEvent.setup();
    render(<StoresSection {...props} canEdit />);
    await user.click(screen.getByRole("button", { name: "More for Outlet" }));
    await user.click(screen.getByRole("menuitem", { name: "Set volume" }));
    await user.selectOptions(screen.getByLabelText("Volume"), "g2");
    await user.click(screen.getByRole("button", { name: "Save volume" }));
    expect(mocks.setVolume).toHaveBeenCalledWith("s2", "g2");

    await user.click(screen.getByRole("button", { name: "More for Outlet" }));
    await user.click(screen.getByRole("menuitem", { name: "Set climate" }));
    await user.selectOptions(screen.getByLabelText("Climate"), "");
    await user.click(screen.getByRole("button", { name: "Save climate" }));
    expect(mocks.setStoreClimate).toHaveBeenCalledWith("s2", null);
  });
});
