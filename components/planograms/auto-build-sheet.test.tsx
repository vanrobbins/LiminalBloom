import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ pickerSearch: vi.fn(), autoBuildAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/actions", () => ({ pickerSearch: actions.pickerSearch }));
vi.mock("@/app/(app)/planograms/auto-build-actions", () => ({ autoBuildAction: actions.autoBuildAction }));
const media = vi.hoisted(() => ({ phone: false }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "phone", useMediaQuery: () => media.phone }));

import type { AiStatus } from "@/lib/ai/status";
import type { PlanogramFace } from "@/lib/planograms/types";

import { AutoBuildSheet } from "./auto-build-sheet";
import type { GridItem } from "./grid-items";

const face = (faceId: string, label: string) => ({ faceId, label }) as PlanogramFace;
const FACES = [face("f-up", "Upper"), face("f-low", "Lower")];
const ready: AiStatus = { state: "ready", canConnect: false, usedToday: 5, dailyCap: 20, model: "claude-sonnet-5-5" };
const item = (productId: string, faceId: string, productName: string) => ({ id: productId, faceId, productId, productName, styleNumber: null, colorWord: "Oat" }) as GridItem;
const BASE = [item("p-sweater", "f-up", "Crew sweater"), item("p-tee", "f-low", "Pocket tee")];

function mount(over: Partial<React.ComponentProps<typeof AutoBuildSheet>> = {}) {
  const onBuilt = vi.fn();
  const onOpenChange = vi.fn();
  render(<AutoBuildSheet open onOpenChange={onOpenChange} fixtureId="fx" faces={FACES} isSet={false} currentFaceId="f-up" baseItems={BASE} status={ready} onBuilt={onBuilt} onInReview={vi.fn()} {...over} />);
  return { onBuilt, onOpenChange };
}

const proposal = { requestId: "r1", mode: "fill", faceIds: ["f-up"], baseVersion: 1, replaces: [], placements: [], leftOut: [], unmatched: 0, note: null };

describe("AutoBuildSheet", () => {
  beforeEach(() => {
    actions.pickerSearch.mockReset().mockResolvedValue([]);
    actions.autoBuildAction.mockReset();
    media.phone = false;
  });

  it("shows the faces only when there is a choice, the one on screen picked", () => {
    mount();
    expect(screen.getByRole("checkbox", { name: "Upper" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Lower" })).not.toBeChecked();
  });

  it("has no faces choice for one face", () => {
    mount({ faces: [FACES[0]] });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("picks every face of a set by default, and keeps at least one", async () => {
    mount({ isSet: true });
    expect(screen.getByRole("checkbox", { name: "Lower" })).toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "Lower" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Upper" }));
    expect(screen.getByRole("checkbox", { name: "Upper" })).toBeChecked();
  });

  it("Rearrange fills the products from the faces once; removed chips stay removed", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Rearrange" }));
    expect(screen.getByText("Crew sweater · Oat")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Remove Crew sweater" }));
    await userEvent.click(screen.getByRole("button", { name: "Fill open space" }));
    await userEvent.click(screen.getByRole("button", { name: "Rearrange" }));
    expect(screen.queryByText("Crew sweater · Oat")).toBeNull();
  });

  it("caps the picks at 40 with words", async () => {
    const many = Array.from({ length: 41 }, (_, i) => item(`p${i}`, "f-up", `Product ${i}`));
    mount({ baseItems: many });
    await userEvent.click(screen.getByRole("button", { name: "Add what's on these faces" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Pick up to 40 products.");
    expect(screen.queryByText(/Product 0/)).toBeNull();
  });

  it("counts the guidance from 250 characters", async () => {
    mount();
    const box = screen.getByLabelText("Guidance");
    expect(screen.getByText("Optional. Up to 300 characters.")).toBeInTheDocument();
    await userEvent.click(box);
    await userEvent.paste("x".repeat(260));
    expect(screen.getByText("260 of 300")).toBeInTheDocument();
  });

  it("says what is left today under Build, and the pointer when AI is not connected", () => {
    mount();
    expect(screen.getByText("15 of 20 left today")).toBeInTheDocument();
  });

  it("not connected: Build is the disabled button with its pointer, and sends nothing", async () => {
    mount({ status: { ...ready, state: "not_connected", dailyCap: null } });
    expect(screen.getByRole("button", { name: "Build" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("AI isn't connected for this store yet.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Build" }));
    expect(actions.autoBuildAction).not.toHaveBeenCalled();
  });

  it("builds with what was asked, hands the proposal up and closes", async () => {
    actions.autoBuildAction.mockResolvedValue({ status: "proposal", proposal, usedToday: 6 });
    const { onBuilt, onOpenChange } = mount();
    await userEvent.click(screen.getByRole("button", { name: "Add what's on these faces" }));
    await userEvent.click(screen.getByRole("button", { name: "Build" }));
    expect(actions.autoBuildAction).toHaveBeenCalledWith("fx", { faceIds: ["f-up"], productIds: ["p-sweater"], mode: "fill", guidance: "" });
    expect(onBuilt).toHaveBeenCalledWith(proposal, [expect.objectContaining({ id: "p-sweater", name: "Crew sweater" })]);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("asks for a product before sending anything", async () => {
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Build" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Pick at least one product.");
    expect(actions.autoBuildAction).not.toHaveBeenCalled();
  });

  it("shows a failure's words and the new count", async () => {
    actions.autoBuildAction.mockResolvedValue({ status: "failed", reason: "bad_response", message: "Auto-Build didn't return a layout. Try again.", usedToday: 6 });
    mount();
    await userEvent.click(screen.getByRole("button", { name: "Add what's on these faces" }));
    await userEvent.click(screen.getByRole("button", { name: "Build" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Auto-Build didn't return a layout. Try again.");
    expect(screen.getByText("14 of 20 left today")).toBeInTheDocument();
  });

  it("Stop closes the sheet and drops a reply that comes after it", async () => {
    let finish: (reply: unknown) => void = () => {};
    actions.autoBuildAction.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { onBuilt, onOpenChange } = mount();
    await userEvent.click(screen.getByRole("button", { name: "Add what's on these faces" }));
    await userEvent.click(screen.getByRole("button", { name: "Build" }));
    expect(screen.getByText("Usually under a minute.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop" }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    await act(async () => finish({ status: "proposal", proposal, usedToday: 6 }));
    expect(onBuilt).not.toHaveBeenCalled();
  });
});
