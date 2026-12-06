import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const actions = vi.hoisted(() => ({ skipSetupStep: vi.fn(), unskipSetupStep: vi.fn(), skipRemainingSteps: vi.fn() }));
vi.mock("@/app/(app)/setup/actions", () => actions);
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { builtinRole } from "@/lib/access/roles";
import { setupProgress, type SetupFacts, type SetupAi } from "@/lib/setup/steps";

import { SetupList } from "./setup-list";

const NEW: SetupFacts = { hasOutline: false, zoneCount: 0, fixtureCount: 0, productCount: 0, anyPublished: false, publishedCount: 0, firstPublishedName: null, firstUnpublished: null, memberCount: 0, pendingInvitations: 0, isCompanyStore: false };
const progress = (facts: Partial<SetupFacts> = {}, skips: { step: string; name: string }[] = [], ai: SetupAi = null, role: Parameters<typeof builtinRole>[0] = "store_manager") =>
  setupProgress({ ...NEW, ...facts }, builtinRole(role), skips, ai);
const view = (p = progress()) => render(<SetupList progress={p} storeName="Pioneer Place" />);

beforeEach(() => {
  actions.skipSetupStep.mockReset().mockResolvedValue({ status: "ok" });
  actions.unskipSetupStep.mockReset().mockResolvedValue({ status: "ok" });
  actions.skipRemainingSteps.mockReset().mockResolvedValue({ status: "ok", skipped: 5 });
  window.location.hash = "";
});

describe("SetupList", () => {
  it("is an ordered list with one step expanded: the first open one", () => {
    view();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    const toggles = screen.getAllByRole("button", { expanded: true });
    expect(toggles).toHaveLength(1);
    expect(toggles[0]).toHaveTextContent("1. Draw the store and its zones");
    expect(screen.getByRole("link", { name: "Draw the map" })).toHaveAttribute("href", "/layout/edit?setup=1");
    expect(screen.getByText("0 of 5 done")).toBeInTheDocument();
  });

  it("says Next, Waiting and Optional in words", () => {
    view(progress({}, [], { state: "not_connected", model: null }));
    expect(screen.getByText("Next")).toBeInTheDocument();
    expect(screen.getAllByText("Waiting")).toHaveLength(2);
    expect(screen.getByText("Optional")).toBeInTheDocument();
  });

  it("opens another step on tap and closes the first", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: /3\. Bring in your products/ }));
    expect(screen.getByRole("link", { name: "Import a spreadsheet" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Draw the map" })).not.toBeInTheDocument();
  });

  it("falls back to the first open step when the expanded one is skipped", () => {
    const { rerender } = view();
    expect(screen.getAllByRole("button", { expanded: true })[0]).toHaveTextContent("1. Draw the store");
    rerender(<SetupList progress={progress({}, [{ step: "map", name: "Sam" }])} storeName="Pioneer Place" />);
    const open = screen.getAllByRole("button", { expanded: true });
    expect(open).toHaveLength(1);
    expect(open[0]).toHaveTextContent("2. Add fixtures");
  });

  it("shows done as one line with Done, its count and an Open link", () => {
    view(progress({ hasOutline: true, zoneCount: 3, fixtureCount: 8 }));
    const line = screen.getAllByRole("listitem")[0];
    expect(within(line).getByText("Done · 3 zones")).toBeInTheDocument();
    expect(within(line).getByRole("link", { name: "Open Draw the store and its zones" })).toHaveAttribute("href", "/layout");
  });

  it("shows skipped with the name and Undo skip, which calls the action", async () => {
    view(progress({}, [{ step: "team", name: "Sam Lee" }]));
    expect(screen.getByText("Skipped by Sam Lee")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo skip" }));
    expect(actions.unskipSetupStep).toHaveBeenCalledWith("team");
  });

  it("Skip for now calls the action for the expanded step; a refusal shows in words", async () => {
    actions.skipSetupStep.mockResolvedValue({ status: "refused", message: "Your role can't do that step." });
    view();
    await userEvent.click(screen.getByRole("button", { name: "Skip for now" }));
    expect(actions.skipSetupStep).toHaveBeenCalledWith("map");
    expect(await screen.findByRole("status")).toHaveTextContent("Your role can't do that step.");
  });

  it("calls the AI step's skip Not now", async () => {
    window.location.hash = "#ai";
    view(progress({}, [], { state: "not_connected", model: null }));
    expect(await screen.findByRole("button", { name: "Not now" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Connect AI" })).toHaveAttribute("href", "/store?setup=1#ai");
  });

  it("opens the step named in the hash", async () => {
    window.location.hash = "#team";
    view();
    expect(await screen.findByRole("link", { name: "Invite people" })).toHaveAttribute("href", "/store?invite=1&setup=1");
    expect(screen.queryByRole("link", { name: "Draw the map" })).not.toBeInTheDocument();
  });

  it("ignores a hash that is not a step", async () => {
    window.location.hash = "#nope";
    view();
    expect(screen.getByRole("link", { name: "Draw the map" })).toBeInTheDocument();
  });
});

describe("Skip the rest", () => {
  it("confirms with the count in the title and Cancel focused, then calls the action", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: "Skip the rest" }));
    expect(screen.getByRole("dialog", { name: "Skip the 5 steps left?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Skip the rest" }));
    expect(actions.skipRemainingSteps).toHaveBeenCalledTimes(1);
  });

  it("Cancel closes without skipping", async () => {
    view();
    await userEvent.click(screen.getByRole("button", { name: "Skip the rest" }));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(actions.skipRemainingSteps).not.toHaveBeenCalled();
  });

  it("is offered only with two or more steps left", () => {
    view(progress({ hasOutline: true, zoneCount: 1, fixtureCount: 1, productCount: 1, anyPublished: true, publishedCount: 1 }));
    expect(screen.queryByRole("button", { name: "Skip the rest" })).not.toBeInTheDocument();
  });
});

describe("the ends of the list", () => {
  it("says the store is set up and offers the Hub when nothing is left", () => {
    view(progress({ hasOutline: true, zoneCount: 1, fixtureCount: 1, productCount: 1, anyPublished: true, publishedCount: 1, memberCount: 1 }));
    expect(screen.getByText("Pioneer Place is set up.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Hub" })).toHaveAttribute("href", "/home");
  });

  it("tells a viewer with no step that nothing needs their role", () => {
    view(progress({}, [], null, "sales_associate"));
    expect(screen.getByText("Nothing here needs your role.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Hub" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("shows only a VM Worker's planogram step, with a waiting line and no action", () => {
    view(progress({}, [], null, "vm_worker"));
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Needs a fixture and a product first.")).toBeInTheDocument();
  });
});
