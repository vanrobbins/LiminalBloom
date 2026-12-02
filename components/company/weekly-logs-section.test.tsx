// /company's Weekly logs: the week picker, a sent row opening its lines, and "Not sent" as plain text (0.7.9 F-S1).

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ weeks: vi.fn(), lines: vi.fn() }));
vi.mock("@/app/(app)/company/weekly-actions", () => ({ weeklyLogsAction: mocks.weeks, companyLogLinesAction: mocks.lines }));

import { WeeklyLogsSection } from "./weekly-logs-section";

const row = (storeId: string, name: string, sent: boolean) => ({
  storeId,
  storeName: name,
  regionName: "West",
  zone: "America/New_York",
  sent: sent ? { reportId: `rp-${storeId}`, by: "Jo", at: new Date("2026-11-24T15:00:00Z"), sold: 318, products: 40 } : null,
});
const FIRST = [row("s1", "Elm St", true), row("s2", "Oak Ave", false)];
const WEEKS = ["2026-11-23", "2026-11-16"];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.lines.mockResolvedValue({ lines: [{ productId: "p1", name: "Pant", color: "Navy", styleNumber: null, sizeLabel: "32", onHand: 4, sold: 2 }], hasMore: false });
});

describe("WeeklyLogsSection", () => {
  it("changes the rows when another week is picked", async () => {
    mocks.weeks.mockResolvedValue([row("s1", "Elm St", false), row("s2", "Oak Ave", false)]);
    render(<WeeklyLogsSection rows={FIRST} week={WEEKS[0]} weeks={WEEKS} />);
    expect(screen.getByText("Nov 23–29 · 1 of 2 stores sent")).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Week of Nov 16" })).toBeInTheDocument();
    await userEvent.setup().selectOptions(screen.getByLabelText("Week"), "2026-11-16");
    await waitFor(() => expect(screen.getByText("Nov 16–22 · 0 of 2 stores sent")).toBeInTheDocument());
    expect(mocks.weeks).toHaveBeenCalledWith("2026-11-16");
  });

  it("opens a sent row's lines, and a Not sent row is plain text", async () => {
    render(<WeeklyLogsSection rows={FIRST} week={WEEKS[0]} weeks={WEEKS} />);
    expect(screen.getAllByRole("button", { name: /Elm St/ })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Oak Ave/ })).toBeNull();
    expect(screen.getByText("Not sent")).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole("button", { name: /Elm St/ }));
    expect(await screen.findByText("Pant · Navy · 32")).toBeInTheDocument();
    expect(mocks.lines).toHaveBeenCalledWith("s1", "rp-s1", "", 0);
  });

  it("says so when the week can't be loaded", async () => {
    mocks.weeks.mockResolvedValue(null);
    render(<WeeklyLogsSection rows={FIRST} week={WEEKS[0]} weeks={WEEKS} />);
    await userEvent.setup().selectOptions(screen.getByLabelText("Week"), "2026-11-16");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load that week");
  });

  it("titles the sheet by the spec: store, weekly log, week of the Monday", async () => {
    render(<WeeklyLogsSection rows={FIRST} week={WEEKS[0]} weeks={WEEKS} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Elm St/ }));
    expect(await screen.findByRole("dialog", { name: "Elm St · weekly log, week of Nov 23" })).toBeInTheDocument();
  });

  it("while another week loads, the old week's rows are not shown or openable under the new label", async () => {
    let resolve: (rows: ReturnType<typeof row>[]) => void = () => {};
    mocks.weeks.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<WeeklyLogsSection rows={FIRST} week={WEEKS[0]} weeks={WEEKS} />);
    await userEvent.setup().selectOptions(screen.getByLabelText("Week"), "2026-11-16");
    expect(screen.getByText("Nov 16–22", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(screen.queryByRole("button", { name: /Elm St/ })).toBeNull();
    resolve([row("s1", "Elm St", true)]);
    expect(await screen.findByRole("button", { name: /Elm St/ })).toBeInTheDocument();
    expect(screen.queryByText("Loading…")).toBeNull();
  });

  it("after a failed load the old rows are gone and Try again asks for that week once more", async () => {
    mocks.weeks.mockResolvedValueOnce(null).mockResolvedValueOnce([row("s1", "Elm St", true)]);
    render(<WeeklyLogsSection rows={FIRST} week={WEEKS[0]} weeks={WEEKS} />);
    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("Week"), "2026-11-16");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load that week");
    expect(screen.queryByRole("button", { name: /Elm St/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Elm St/ })).toBeInTheDocument();
    expect(mocks.weeks).toHaveBeenLastCalledWith("2026-11-16");
  });
});
