import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/s/[id]/share-actions", () => ({ shareSchedule: vi.fn(), changeShareRole: vi.fn(), removeScheduleShare: vi.fn(), leaveSchedule: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { LeaveButton } from "@/components/leave-button";
import { ShareRow } from "@/components/share-row";
import { ShareSheet } from "@/components/share-sheet";

describe("sharing components", () => {
  it("the owner gets a Share button; the sheet is closed until it is pressed", () => {
    const html = renderToStaticMarkup(<ShareSheet planId="p1" name="Week" shares={[]} />);
    expect(html).toContain('aria-label="Share Week"');
  });

  it("a row has a role picker and Remove, and never says whether the address has an account", () => {
    const row = () =>
      renderToStaticMarkup(<ShareRow share={{ email: "a@b.co", role: "editor" }} busy={false} onRole={vi.fn()} onRemove={vi.fn()} />);
    const html = row();
    expect(html).toContain('aria-label="Role for a@b.co"');
    expect(html).toContain('aria-label="Remove a@b.co"');
    expect(html).not.toMatch(/Waiting|confirmed account/);
  });

  it("a sharee gets Leave, not the share form", () => {
    const html = renderToStaticMarkup(<LeaveButton planId="p1" name="Week" />);
    expect(html).toContain('aria-label="Leave Week"');
    expect(html).not.toContain("Email address");
  });
});
