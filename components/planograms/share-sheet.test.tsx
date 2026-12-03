// The share sheet by role (0.7.6 spec 4.1): everyone gets the member link; publishers also get public links, the
// new link shown once, caps in words, and a confirm before Turn off.

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ makeShareLinkAction: vi.fn(), shareLinksAction: vi.fn(), turnOffShareLinkAction: vi.fn() }));
vi.mock("@/app/(app)/planograms/share-actions", () => actions);

import { ShareSheet } from "./share-sheet";

const row = { id: "l1", createdByName: "Jo", expiresAt: "2026-12-08T12:00:00.000Z", turnedOffAt: null, turnedOffByName: null, openCount: 3, active: true };
const ended = { ...row, id: "l2", active: false, turnedOffAt: "2026-12-02T00:00:00.000Z", turnedOffByName: "Sam", openCount: 1 };

async function open(canPublish: boolean) {
  const user = userEvent.setup();
  render(<ShareSheet fixtureId="fx" planogramId="pl" storeId="st" fixtureName="Denim wall" canPublish={canPublish} />);
  await user.click(screen.getByRole("button", { name: "Share" }));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  actions.shareLinksAction.mockResolvedValue({ status: "ok", links: [row, ended] });
});

describe("ShareSheet", () => {
  it("a non-publisher sees the member link only and never asks for the public list", async () => {
    await open(false);
    expect(screen.getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.getByLabelText("Denim wall address")).toHaveValue(`${window.location.origin}/planograms/fx?store=st`);
    expect(screen.queryByText("Make a public link")).toBeNull();
    expect(actions.shareLinksAction).not.toHaveBeenCalled();
  });

  it("the address field is 16 px or more so a phone does not zoom on focus", async () => {
    await open(false);
    expect(screen.getByLabelText("Denim wall address")).toHaveClass("text-base");
  });

  it("copies the member link and says so", async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    const user = await open(false);
    Object.defineProperty(navigator, "clipboard", { value: { writeText: write }, configurable: true });
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(write).toHaveBeenCalledWith(`${window.location.origin}/planograms/fx?store=st`);
    expect(await screen.findByText("Link copied")).toBeInTheDocument();
  });

  it("a publisher lists active links in words and folds ended ones", async () => {
    await open(true);
    expect(await screen.findByText(/Made by Jo · ends Dec 8 · opened 3 times/)).toBeInTheDocument();
    expect(screen.getByText(/Ended links \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/Turned off by Sam/)).toBeInTheDocument();
  });

  it("shows a new link once, with its date, and defaults to 7 days", async () => {
    actions.makeShareLinkAction.mockResolvedValue({ status: "made", id: "l3", token: "abc123", expiresAt: "2026-12-08T12:00:00.000Z" });
    const user = await open(true);
    expect(screen.getByRole("button", { name: "7 days" })).toHaveAttribute("aria-pressed", "true");
    await user.click(await screen.findByRole("button", { name: "Make a public link" }));
    expect(actions.makeShareLinkAction).toHaveBeenCalledWith("pl", 7);
    expect(await screen.findByDisplayValue(`${window.location.origin}/s/abc123`)).toBeInTheDocument();
    expect(screen.getByText("Anyone with this link can see the published planogram until Dec 8. No sign-in needed.")).toBeInTheDocument();
  });

  it("says what to do at a cap", async () => {
    actions.makeShareLinkAction.mockResolvedValue({ status: "planogram-cap", message: "This planogram has 5 public links. Turn one off to make another." });
    const user = await open(true);
    await user.click(await screen.findByRole("button", { name: "Make a public link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This planogram has 5 public links. Turn one off to make another.");
  });

  it("asks before turning a link off, and turns it off on confirm", async () => {
    actions.turnOffShareLinkAction.mockResolvedValue({ status: "off" });
    const user = await open(true);
    await user.click(await screen.findByRole("button", { name: "Turn off" }));
    expect(actions.turnOffShareLinkAction).not.toHaveBeenCalled();
    expect(screen.getByText("Turn off this link? Anyone using it will see that it ended.")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Turn off" })[0]);
    await waitFor(() => expect(actions.turnOffShareLinkAction).toHaveBeenCalledWith("l1"));
    await waitFor(() => expect(actions.shareLinksAction).toHaveBeenCalledTimes(2));
  });
});
