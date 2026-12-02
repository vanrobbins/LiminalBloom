import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { ReviewQueue } from "./review-queue";

const now = new Date("2026-12-01T14:00:00Z");
const row = { id: "r1", fixtureId: "fx1", fixtureName: "Denim Wall", kind: "planogram" as const, sentByName: "Jo", sentNote: "Moved denim\nsecond line", createdAt: new Date("2026-12-01T12:00:00Z") };

describe("ReviewQueue", () => {
  it("renders nothing when nothing waits", () => {
    const { container } = render(<ReviewQueue rows={[]} now={now} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is the #review section, one link per row with name, kind, sender, age and the note's first line", () => {
    render(<ReviewQueue rows={[row]} now={now} />);
    expect(screen.getByTestId("review-queue")).toHaveAttribute("id", "review");
    expect(screen.getByRole("heading", { level: 2, name: /Waiting for review/ })).toBeInTheDocument();
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/planograms/fx1");
    expect(link).toHaveTextContent("Denim Wall");
    expect(link).toHaveTextContent("Planogram");
    expect(link).toHaveTextContent("Jo, 2 h ago");
    expect(link).toHaveTextContent("Moved denim");
    expect(link).not.toHaveTextContent("second line");
  });

  it("opens a Quick Adjust on its adjust page and says so", () => {
    render(<ReviewQueue rows={[{ ...row, kind: "adjustment", sentNote: null }]} now={now} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/planograms/fx1/adjust");
    expect(screen.getByRole("link")).toHaveTextContent("Quick Adjust");
  });
});
