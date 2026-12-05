// The status row shows only what applies (0.7.0.5 task 10): the Draft | Published
// toggle only once something was published, the due date only once set.

import { useEffect } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/app/(app)/planograms/actions", () => ({ setDueDateAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
const media = vi.hoisted(() => ({ phone: false }));
vi.mock("@/components/store-map/use-media-query", () => ({ PHONE_QUERY: "", useMediaQuery: () => media.phone }));

import type { PublishedVersion } from "@/lib/planograms/queries";

import { StatusRow } from "./status-row";

const latest: PublishedVersion = { number: 4, publishedAt: new Date("2026-10-08T15:05:00Z"), publishedByName: "Van", summary: null, placements: [] };
type Props = React.ComponentProps<typeof StatusRow>;
const show = ({ children = null, ...over }: Partial<Props> = {}) =>
  render(
    <StatusRow fixtureId="fx" latest={latest} hasDraft view="draft" onView={vi.fn()} dueDate={null} today="2026-10-10" canSetDueDate status={null} {...over}>
      {children}
    </StatusRow>,
  );

describe("StatusRow", () => {
  beforeEach(() => {
    media.phone = false;
  });

  it("the corner bar is first in the page at every size, so tab order is what a phone shows", () => {
    for (const phone of [true, false]) {
      media.phone = phone;
      const { container, unmount } = show({ dueDate: "2026-10-14", status: { kind: "refused", message: "Blocked" }, children: <div data-corner-bar tabIndex={0} /> });
      const bar = container.querySelector("[data-corner-bar]")!;
      const others = [...container.querySelectorAll("[data-status-row] > :not([data-corner-bar])")];
      expect(others.length).toBeGreaterThan(1);
      for (const other of others) expect(bar.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING, other.outerHTML).toBeTruthy();
      unmount();
    }
  });

  it("crossing the phone width does not remount the corner bar (an open dialog and its state survive)", () => {
    const mounts = vi.fn();
    function Bar() {
      useEffect(() => {
        mounts();
      }, []);
      return <div data-corner-bar />;
    }
    const tree = () => (
      <StatusRow fixtureId="fx" latest={latest} hasDraft view="draft" onView={vi.fn()} dueDate={null} today="2026-10-10" canSetDueDate status={null}>
        <Bar />
      </StatusRow>
    );
    media.phone = false;
    const { rerender } = render(tree());
    const bar = document.querySelector("[data-corner-bar]");
    media.phone = true;
    rerender(tree());
    media.phone = false;
    rerender(tree());
    expect(document.querySelector("[data-corner-bar]")).toBe(bar);
    expect(mounts).toHaveBeenCalledTimes(1);
  });

  it("never published: no toggle and no info button, just a quiet \"Draft · not published\"", () => {
    show({ latest: null });
    expect(screen.getByText("Draft · not published")).toHaveClass("text-sm", "text-ink-muted");
    expect(screen.queryByRole("group", { name: "Show" })).toBeNull();
    expect(screen.queryByRole("button", { name: /What.s draft/ })).toBeNull();
    expect(screen.queryByText(/^Not published$/)).toBeNull();
  });

  it("published at least once, with a draft: the toggle shows and the version isn't repeated beside it", () => {
    show();
    expect(screen.getByRole("group", { name: "Show" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Draft" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText(/Version 4/)).toBeNull();
    expect(screen.queryByRole("button", { name: /What.s draft/ })).toBeNull();
  });

  it("the toggle's tooltip explains drafts and carries the version line", async () => {
    show();
    await userEvent.hover(screen.getByRole("group", { name: "Show" }));
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Publishing makes the draft the version everyone sees.");
    expect(tip).toHaveTextContent(/Version 4 · published .* by Van/);
  });

  it("published with no draft: the version line, no toggle", () => {
    show({ hasDraft: false, view: "published" });
    expect(screen.getByText(/Version 4 · published/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Show" })).toBeNull();
  });

  it("the due date is a chip only when set, and a tap opens the editor", async () => {
    const { unmount } = show();
    expect(screen.queryByRole("button", { name: /due/i })).toBeNull();
    unmount();
    show({ dueDate: "2026-10-14" });
    await userEvent.click(screen.getByRole("button", { name: "Due Oct 14" }));
    expect(screen.getByRole("dialog", { name: "Change due date" })).toBeInTheDocument();
  });

  it("an overdue date keeps its warning style", () => {
    show({ dueDate: "2026-10-01" });
    expect(screen.getByRole("button", { name: /^Overdue/ })).toHaveAttribute("data-overdue");
  });

  it("says Set on the floor, by whom, once a task has marked the published version, and says nothing otherwise", () => {
    const { container, unmount } = show({ floorSet: { at: new Date("2026-12-03T15:05:00Z"), by: "Sam Lee" } });
    expect(container.querySelector("[data-floor-set]")).toHaveTextContent(/Set on the floor .* · Sam Lee/);
    expect(screen.getByRole("button", { name: "What's set on the floor?" })).toBeInTheDocument();
    unmount();
    const none = show();
    expect(none.container.querySelector("[data-floor-set]")).toBeNull();
  });
});
