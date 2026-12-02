import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { EmailText } from "./email-text";

function html(email: string, className?: string) {
  const { container } = render(<EmailText email={email} className={className} />);
  return container.querySelector("span")!;
}

describe("EmailText", () => {
  it("allows a break after @ and before each dot, and nowhere else", () => {
    expect(html("first.last@example.co.uk").innerHTML).toBe("first<wbr>.last@<wbr>example<wbr>.co<wbr>.uk");
  });

  it("puts no break in an address with no dots", () => {
    expect(html("pat@store").innerHTML).toBe("pat@<wbr>store");
  });

  it("keeps the text exactly as given", () => {
    const email = "rhea.north+sales@example.com";
    expect(html(email).textContent).toBe(email);
  });

  it("keeps wrap-break-word as the last resort, with the caller's classes", () => {
    const span = html("rhea@example.com", "text-sm text-ink-muted");
    expect(span.className).toBe("text-sm text-ink-muted wrap-break-word");
  });
});
