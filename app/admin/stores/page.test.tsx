// /admin/stores: the guard first, the list, and a muted line only while deleted stores are stuck on their leftovers (0.8.10 spec §4.5).

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ guard: vi.fn(), list: vi.fn(), stuck: vi.fn() }));
vi.mock("@/lib/admin/guard", () => ({ requirePlatformAdmin: mocks.guard }));
vi.mock("@/lib/admin/reads", () => ({ listStores: mocks.list }));
vi.mock("@/lib/stores/sweep", () => ({ stuckStoreLeftovers: mocks.stuck }));
vi.mock("@/components/admin/store-list", () => ({ StoreList: () => <ul data-testid="stores" /> }));
vi.mock("@/components/admin/pager", () => ({ Pager: () => null }));

import AdminStoresPage from "./page";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.list.mockResolvedValue({ stores: [], page: 1, pages: 1 });
  mocks.stuck.mockResolvedValue(0);
});

const show = async () => render(await AdminStoresPage({ searchParams: Promise.resolve({}) }));

describe("/admin/stores leftovers line", () => {
  it("says nothing while every deleted store is clean", async () => {
    await show();
    expect(screen.queryByText(/leftovers/)).toBeNull();
  });

  it("counts the deleted stores that gave up cleaning", async () => {
    mocks.stuck.mockResolvedValue(3);
    await show();
    expect(screen.getByText(/^3 deleted stores still have leftovers/)).toBeInTheDocument();
    mocks.stuck.mockResolvedValue(1);
    await show();
    expect(screen.getByText(/^1 deleted store still has leftovers/)).toBeInTheDocument();
  });

  it("awaits the admin guard first", async () => {
    mocks.guard.mockRejectedValue(new Error("redirect"));
    await expect(show()).rejects.toThrow("redirect");
    expect(mocks.list).not.toHaveBeenCalled();
  });
});
