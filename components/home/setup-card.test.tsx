import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { builtinRole } from "@/lib/access/roles";
import { setupProgress, type SetupAi, type SetupFacts } from "@/lib/setup/steps";

import { SetupCard } from "./setup-card";

const NEW: SetupFacts = { hasOutline: false, zoneCount: 0, fixtureCount: 0, productCount: 0, anyPublished: false, publishedCount: 0, firstPublishedName: null, firstUnpublished: null, memberCount: 0, pendingInvitations: 0, isCompanyStore: false };
const card = (facts: Partial<SetupFacts> = {}, skips: { step: string; name: string }[] = [], ai: SetupAi = null) =>
  render(<SetupCard setup={setupProgress({ ...NEW, ...facts }, builtinRole("store_manager"), skips, ai)} />);

describe("SetupCard", () => {
  it("is named Set up the store, with the progress line", () => {
    card();
    expect(screen.getByRole("heading", { level: 2, name: "Set up the store" })).toBeInTheDocument();
    expect(screen.getByText("0 of 5 done")).toBeInTheDocument();
  });

  it("links each open step to its place on /setup and says why a waiting one waits", () => {
    card();
    const links = screen.getAllByRole("link");
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/setup#map", "/setup#fixtures", "/setup#products", "/setup#planogram", "/setup#team", "/setup"]);
    expect(screen.getByText("Draw the map first.")).toBeInTheDocument();
    expect(screen.getByText("Needs a fixture and a product first.")).toBeInTheDocument();
  });

  it("leaves done and skipped steps out of the rows and counts them", () => {
    card({ hasOutline: true, zoneCount: 1 }, [{ step: "team", name: "Jo" }]);
    expect(screen.getByText("1 of 5 done · 1 skipped")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Draw the store and its zones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Invite your team" })).not.toBeInTheDocument();
  });

  it("never lists the optional AI step", () => {
    card({}, [], { state: "not_connected", model: null });
    expect(screen.queryByText("Connect AI")).not.toBeInTheDocument();
  });

  it("ends with Continue setup", () => {
    card();
    expect(screen.getByRole("link", { name: "Continue setup" })).toHaveAttribute("href", "/setup");
  });
});
