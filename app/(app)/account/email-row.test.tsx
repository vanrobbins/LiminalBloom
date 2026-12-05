import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/app/(auth)/verify-email/actions", () => ({ sendConfirmLink: vi.fn() }));

import { EmailRow } from "./email-row";

describe("EmailRow", () => {
  it("says Confirmed", () => {
    render(<dl><EmailRow email="a@b.co" status="confirmed" /></dl>);
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says Not confirmed with a Send link button", () => {
    render(<dl><EmailRow email="a@b.co" status="unconfirmed" /></dl>);
    expect(screen.getByText("Not confirmed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send link" })).toBeInTheDocument();
  });

  it("shows only the address when mail is off", () => {
    render(<dl><EmailRow email="a@b.co" status="off" /></dl>);
    expect(screen.queryByText(/onfirmed/)).toBeNull();
  });
});
