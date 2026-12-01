import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ setup: vi.fn(), current: vi.fn(), submit: vi.fn() }));
vi.mock("@/app/(app)/products/stock-log/actions", () => ({
  stockLogSetupAction: mocks.setup,
  currentLogForAction: mocks.current,
  submitStockLogAction: mocks.submit,
}));

import { UploadSteps } from "./upload-steps";

const SETUP = {
  zone: "America/New_York",
  thisWeek: { week: "2026-11-23", current: "2026-11-30", log: null },
  mapping: null,
  catalog: [{ id: "p1", name: "Chino", styleNumber: "C1", carried: true, sizes: [{ id: "s1", sku: "SKU-30" }] }],
};
const csv = (text: string) => new File([text], "stock.csv", { type: "text/csv" });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.setup.mockResolvedValue(SETUP);
  mocks.current.mockResolvedValue(null);
});

async function toColumns(user: ReturnType<typeof userEvent.setup>, text = "SKU,On hand,Sold\nSKU-30,4,2\nNOPE,1,0\n") {
  await user.click(await screen.findByRole("button", { name: "Next" }));
  await user.upload(screen.getByLabelText("Weekly stock log file"), csv(text));
}

describe("UploadSteps", () => {
  it("starts on the week step and moves to the file step", async () => {
    const user = userEvent.setup();
    render(<UploadSteps showTable={false} onSaved={vi.fn()} />);
    expect(await screen.findByText("Step 1 of 4: Which week")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("Step 2 of 4: The file")).toBeInTheDocument();
  });

  it("reads the columns from the file, then previews the totals and what was left out", async () => {
    const user = userEvent.setup();
    render(<UploadSteps showTable={false} onSaved={vi.fn()} />);
    await toColumns(user);
    expect(await screen.findByText("Step 3 of 4: Columns")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Step 4 of 4: Check and send")).toBeInTheDocument();
    expect(document.querySelector("[data-log-totals]")).not.toBeNull();
    expect(screen.getByText(/NOPE/)).toBeInTheDocument();
  });

  it("submits the matched lines for the chosen week and reports the save", async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    mocks.submit.mockResolvedValue({ status: "saved", reportId: "r1" });
    render(<UploadSteps showTable={false} onSaved={onSaved} />);
    await toColumns(user);
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Submit" }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalled());
    const sent = mocks.submit.mock.calls[0][0];
    expect(sent.week).toBe("2026-11-23");
    expect(sent.fileName).toBe("stock.csv");
    expect(sent.lines).toEqual([{ productId: "p1", sizeId: "s1", onHand: 4, sold: 2 }]);
    expect(sent.skipped).toBe(1);
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ status: "saved", week: "2026-11-23" })));
  });

  it("says who the log will replace when the week already has one", async () => {
    const user = userEvent.setup();
    mocks.current.mockResolvedValue({ by: "Ana", at: Date.now() });
    render(<UploadSteps showTable={false} onSaved={vi.fn()} />);
    await toColumns(user);
    await user.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText(/Ana/)).toBeInTheDocument();
  });

  it("keeps Submit off when no row matched", async () => {
    const user = userEvent.setup();
    render(<UploadSteps showTable={false} onSaved={vi.fn()} />);
    await toColumns(user, "SKU,On hand,Sold\nNOPE,1,0\n");
    await user.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByRole("button", { name: "Submit" })).toBeDisabled();
    expect(screen.getByText(/No rows matched/)).toBeInTheDocument();
  });

  it("shows a refusal from the server on Submit", async () => {
    const user = userEvent.setup();
    mocks.submit.mockResolvedValue({ status: "invalid", message: "That week is closed." });
    render(<UploadSteps showTable={false} onSaved={vi.fn()} />);
    await toColumns(user);
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Submit" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That week is closed.");
  });

  it("shows a failure when the setup cannot load", async () => {
    mocks.setup.mockResolvedValue(null);
    render(<UploadSteps showTable={false} onSaved={vi.fn()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("open the upload");
  });
});
