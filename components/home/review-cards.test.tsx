import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { ReviewCard } from "./review-card";
import { YourDraftsCard } from "./your-drafts-card";

const now = new Date("2026-12-01T14:00:00Z");
const waiting = (id: string, kind: "planogram" | "adjustment") => ({ id, fixtureId: `fx-${id}`, fixtureName: `Rack ${id}`, kind, sentByName: "Jo", sentNote: null, createdAt: new Date("2026-12-01T12:00:00Z") });

describe("ReviewCard", () => {
  it("shows the count, each row with its age, and a link to the whole queue on Planograms", () => {
    render(<ReviewCard work={{ rows: [waiting("1", "planogram"), waiting("2", "adjustment")], total: 7, now }} />);
    expect(screen.getByRole("heading", { level: 2, name: "Waiting for review" })).toBeInTheDocument();
    expect(screen.getByText("7 drafts waiting")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Rack 1/ })).toHaveAttribute("href", "/planograms/fx-1");
    expect(screen.getByRole("link", { name: /Rack 1/ })).toHaveTextContent("Planogram · Jo, 2 h ago");
    expect(screen.getByRole("link", { name: /Rack 2/ })).toHaveAttribute("href", "/planograms/fx-2/adjust");
    expect(screen.getByRole("link", { name: "All on Planograms, 5 more" })).toHaveAttribute("href", "/planograms#review");
  });

  it("uses the singular for one", () => {
    render(<ReviewCard work={{ rows: [waiting("1", "planogram")], total: 1, now }} />);
    expect(screen.getByText("1 draft waiting")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All on Planograms" })).toBeInTheDocument();
  });
});

describe("YourDraftsCard", () => {
  it("says which each row is and opens the editor or adjust page", () => {
    render(
      <YourDraftsCard
        rows={[
          { id: "a", fixtureId: "fa", fixtureName: "Denim Wall", kind: "planogram", status: "Waiting for review" },
          { id: "b", fixtureId: "fb", fixtureName: "Front table", kind: "adjustment", status: "Changes requested · Sam" },
        ]}
      />,
    );
    expect(screen.getByRole("heading", { level: 2, name: "Your drafts" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Denim Wall/ })).toHaveAttribute("href", "/planograms/fa");
    expect(screen.getByRole("link", { name: /Denim Wall/ })).toHaveTextContent("Waiting for review");
    expect(screen.getByRole("link", { name: /Front table/ })).toHaveAttribute("href", "/planograms/fb/adjust");
    expect(screen.getByRole("link", { name: /Front table/ })).toHaveTextContent("Quick Adjust · Changes requested · Sam");
  });
});
