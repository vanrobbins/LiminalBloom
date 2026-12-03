// The admin stores list, store people and lookup form: the small layout rules T-43 to T-45 and the way-out button.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: mocks.signOut } }));

import { SignOutQuiet } from "@/components/auth/sign-out-link";
import type { StoreDetail, StoreRow } from "@/lib/admin/reads";

import { LookupForm } from "./lookup-form";
import { Pager } from "./pager";
import { StoreList } from "./store-list";
import { StorePeople } from "./store-people";

beforeEach(() => vi.clearAllMocks());

const row: StoreRow = { id: "s1", name: "A", createdAt: new Date("2026-11-01T00:00:00Z"), people: 2, managers: [], paused: false, company: null, region: null };

describe("StoreList", () => {
  it("keeps the store link 44 px wide as well as tall, and sets the numbers in tabular figures", () => {
    render(<StoreList stores={[row]} />);
    for (const link of screen.getAllByRole("link", { name: "A", hidden: true })) expect(link).toHaveClass("min-h-11");
    const tableLink = screen.getByRole("table", { hidden: true }).querySelector("a");
    expect(tableLink).toHaveClass("min-w-11");
    expect(screen.getByRole("table", { hidden: true }).querySelector("td:nth-child(2)")).toHaveClass("tabular-nums");
  });
});

describe("StorePeople", () => {
  it("breaks only the email anywhere, never the role", () => {
    const store = { id: "s", name: "S", createdAt: new Date(), company: null, region: null, pause: null, people: [], invitations: [{ id: "i1", email: "a.long@example.com", roleName: "Sales Associate", expiresAt: new Date(Date.now() + 1e9), expired: false }] } as StoreDetail;
    render(<StorePeople store={store} />);
    expect(screen.getByText("a.long@example.com")).toHaveClass("break-all");
    expect(screen.getByText(/as Sales Associate/)).not.toHaveClass("break-all");
    expect(screen.getByText(/as Sales Associate/).closest("p")).not.toHaveClass("break-all");
  });
});

describe("LookupForm", () => {
  it("lines the button up with the input row from tablet up, with a typographic apostrophe in the hint", () => {
    render(<LookupForm email="" />);
    expect(screen.getByRole("button", { name: "Look up" })).toHaveClass("sm:self-end");
    expect(screen.getByText("The whole address. Capitals don’t matter.")).toBeInTheDocument();
  });
});

describe("Pager", () => {
  it("is not drawn for one page", () => {
    const { container } = render(<Pager base="/admin/stores" q="" page={1} pages={1} />);
    expect(container).toBeEmptyDOMElement();
  });
  it("offers Next only on the first page and Previous only on the last, as 44 px links", () => {
    const { rerender } = render(<Pager base="/admin/stores" q="" page={1} pages={3} />);
    expect(screen.queryByRole("link", { name: "Previous" })).toBeNull();
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/admin/stores?page=2");
    expect(screen.getByRole("link", { name: "Next" })).toHaveClass("min-h-11", "min-w-11");
    rerender(<Pager base="/admin/stores" q="" page={3} pages={3} />);
    expect(screen.queryByRole("link", { name: "Next" })).toBeNull();
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/admin/stores?page=2");
    expect(screen.getByText("Page 3 of 3")).toBeInTheDocument();
  });
});

describe("SignOutQuiet", () => {
  it("signs out", async () => {
    mocks.signOut.mockResolvedValue({ error: null });
    render(<SignOutQuiet />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Sign out" }));
    expect(mocks.signOut).toHaveBeenCalled();
  });
});
