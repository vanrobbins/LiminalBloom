// The Stock section and the Send stock dialog on /company/catalog, and the Weekly logs card: what they read, what they send,
// the reach shown before sending and the result line after.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ preview: vi.fn(), send: vi.fn(), read: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/(app)/company/catalog/stock-actions", () => ({ sendPreviewAction: mocks.preview, sendStockAction: mocks.send, productStockAction: mocks.read }));
vi.mock("@/app/(app)/company/weekly-actions", () => ({ weeklyLogsAction: vi.fn(), companyLogLinesAction: vi.fn() }));

import { SendStockDialog } from "./send-stock-dialog";
import { StockSection } from "./stock-section";
import { WeeklyLogsSection } from "./weekly-logs-section";

const OPTIONS = { canSendAll: true, stores: [{ id: "s1", name: "Elm St" }], regions: [{ id: "r1", name: "West" }], volumes: [{ id: "v1", name: "High" }], climates: [] };
const PLAIN = { status: "ok", targetKind: "all", targetName: "All stores", sizes: [], groups: [{ key: "v1", name: "High", carry: 3, skippedNames: ["Northgate"] }, { key: "none", name: "No volume group", carry: 1, skippedNames: [] }] };
const SIZED = { ...PLAIN, sizes: [{ id: "z30", label: "30" }, { id: "z32", label: "32" }] };

const dialog = (onSent = vi.fn()) => render(<SendStockDialog productId="p1" productName="Navy pant" options={OPTIONS} opener={null} onClose={vi.fn()} onSent={onSent} />);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SendStockDialog", () => {
  it("previews the reach, sends the same number with a request id and hands back the result line", async () => {
    mocks.preview.mockResolvedValue(PLAIN);
    mocks.send.mockResolvedValue({ status: "sent", allocationId: "a", reached: 4, skipped: 1, skippedNames: ["Northgate"], units: 48, replayed: false });
    const onSent = vi.fn();
    const user = userEvent.setup();
    dialog(onSent);
    expect(screen.getByRole("button", { name: "Send stock" })).toBeDisabled();
    await user.type(await screen.findByLabelText("Number for every store"), "12");
    expect((await screen.findByTestId("send-reach")).textContent).toBe("12 to each of 4 stores (48 in all). 1 store doesn't carry it.");
    await user.click(screen.getByRole("button", { name: "Send stock" }));
    await waitFor(() => expect(onSent).toHaveBeenCalledWith("Sent 12 to each of 4 stores (48 in all). 1 store doesn't carry it: Northgate. Assign it to them first."));
    expect(mocks.send).toHaveBeenCalledWith({ productId: "p1", target: { kind: "all" }, amounts: { mode: "same", each: 12 }, requestId: expect.stringMatching(/^[0-9a-f-]{36}$/) });
  });

  it("by volume sends one number per group and previews each group", async () => {
    mocks.preview.mockResolvedValue(PLAIN);
    mocks.send.mockResolvedValue({ status: "sent", allocationId: "a", reached: 4, skipped: 0, skippedNames: [], units: 40, replayed: false });
    const user = userEvent.setup();
    dialog();
    await user.click(await screen.findByRole("button", { name: "By volume" }));
    await user.type(screen.getByLabelText("High number"), "12");
    await user.type(screen.getByLabelText("No volume group number"), "4");
    expect(screen.getByTestId("send-reach").textContent).toBe("High: 12 × 3 stores · No volume group: 4 × 1 store · 40 in all. 1 store doesn't carry it.");
    await user.click(screen.getByRole("button", { name: "Send stock" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalled());
    expect(mocks.send.mock.calls[0][0].amounts).toEqual({ mode: "volume", groups: { v1: 12, none: 4 } });
  });

  it("a sized product asks for one number per size", async () => {
    mocks.preview.mockResolvedValue(SIZED);
    mocks.send.mockResolvedValue({ status: "sent", allocationId: "a", reached: 4, skipped: 0, skippedNames: [], units: 24, replayed: false });
    const user = userEvent.setup();
    dialog();
    await user.type(await screen.findByLabelText("Every store 30"), "2");
    await user.type(screen.getByLabelText("Every store 32"), "4");
    await user.click(screen.getByRole("button", { name: "Send stock" }));
    await waitFor(() => expect(mocks.send).toHaveBeenCalled());
    expect(mocks.send.mock.calls[0][0].amounts).toEqual({ mode: "same", sizes: { z30: 2, z32: 4 } });
  });

  it("won't send when no store in the target carries it, and says why", async () => {
    mocks.preview.mockResolvedValue({ ...PLAIN, groups: [{ key: "none", name: "No volume group", carry: 0, skippedNames: ["A", "B"] }] });
    const user = userEvent.setup();
    dialog();
    await user.type(await screen.findByLabelText("Number for every store"), "3");
    expect((await screen.findByTestId("send-reach")).textContent).toBe("No store carries it. Assign it to them first.");
    expect(screen.getByRole("button", { name: "Send stock" })).toBeDisabled();
  });

  it("shows a refusal in the dialog", async () => {
    mocks.preview.mockResolvedValue({ status: "refused", message: "You can only send stock to a store in your region, or to your region." });
    dialog();
    expect((await screen.findByRole("alert")).textContent).toContain("only send stock to a store in your region");
  });
});

describe("StockSection", () => {
  it("lists each store's number and last week's sales under the totals, then the sent history", async () => {
    mocks.read.mockResolvedValue({
      status: "ok",
      stock: {
        stores: [
          { storeId: "s1", storeName: "Elm St", regionName: "West", onHand: 18, soldLastWeek: 4, loggedLastWeek: true, sizes: [] },
          { storeId: "s2", storeName: "Oak Ave", regionName: "West", onHand: null, soldLastWeek: null, loggedLastWeek: false, sizes: [] },
        ],
        totals: { onHand: 18, sold: 4, stores: 2, withoutLastWeek: 1 },
      },
      sent: [{ id: "a", createdAt: new Date("2026-11-30T15:00:00Z"), targetKind: "region", targetName: "West", quantityPerStore: 12, byVolume: null, storesReached: 2, storesSkipped: 0, actorName: "Ana", units: 24 }],
    });
    render(<StockSection productId="p1" name="Navy pant" options={OPTIONS} />);
    expect(await screen.findByText("18 on hand · 4 sold last week · 2 stores · 1 without last week's log")).toBeInTheDocument();
    expect(screen.getByText("Sold 4 last week")).toBeInTheDocument();
    expect(screen.getByText("No log yet")).toBeInTheDocument();
    expect(screen.getByText(/West · 12 each to 2 stores · 24 in all · Ana/)).toBeInTheDocument();
  });
});

describe("WeeklyLogsSection", () => {
  it("says who sent and who didn't", () => {
    render(
      <WeeklyLogsSection
        weeks={["2026-11-23", "2026-11-16"]}
        week="2026-11-23"
        rows={[
          { storeId: "s1", storeName: "Elm St", regionName: "West", zone: "America/New_York", sent: { reportId: "r1", by: "Jo", at: new Date("2026-11-24T15:00:00Z"), sold: 318, products: 40 } },
          { storeId: "s2", storeName: "Oak Ave", regionName: "East", zone: "America/New_York", sent: null },
        ]}
      />,
    );
    expect(screen.getByText("Nov 23–29 · 1 of 2 stores sent")).toBeInTheDocument();
    expect(screen.getByText("Sent Tue by Jo · 318 sold")).toBeInTheDocument();
    expect(screen.getByText("Not sent")).toBeInTheDocument();
  });
});
