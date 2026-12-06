import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

import { SetupReturn, fromSetup } from "./setup-return";

describe("SetupReturn", () => {
  it("shows a labelled bar with a link to /setup for ?setup=1", () => {
    render(<SetupReturn flag="1" />);
    expect(screen.getByRole("navigation", { name: "Store setup" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to setup" })).toHaveAttribute("href", "/setup");
  });

  it("renders nothing without the flag, or for anything but 1", () => {
    for (const flag of [undefined, "", "0", "true", "/home", "//evil.test", "https://evil.test", ["1", "1"]]) {
      const { container, unmount } = render(<SetupReturn flag={flag} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("never reads the value as a path: the link is /setup whatever the flag looks like", () => {
    expect(fromSetup("/home")).toBe(false);
    render(<SetupReturn flag="1" />);
    expect(screen.getByRole("link").getAttribute("href")).toBe("/setup");
  });
});
