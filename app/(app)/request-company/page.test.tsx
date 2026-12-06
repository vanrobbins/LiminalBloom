// /request-company (spec 0.7.1 5.1, 9.3): guarded by requireSignedIn, framed by who is asking, and one of four
// things: the form (with the confirmation copy when in a company), a waiting request, a rejection above the form
// (so they can ask again), or the owner's "hand it off first".

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ requireSignedIn: vi.fn(), card: vi.fn(), standing: vi.fn(), upgrade: vi.fn() }));
vi.mock("@/lib/current-member", () => ({ requireSignedIn: mocks.requireSignedIn }));
vi.mock("@/lib/companies/request-reads", () => ({ requestCardFor: mocks.card, standingCompanyOf: mocks.standing }));
vi.mock("@/lib/companies/request-upgrade", () => ({ upgradeContext: mocks.upgrade }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/app/(app)/request-company/actions", () => ({ sendCompanyRequestAction: vi.fn(), sendUpgradeRequestAction: vi.fn(), withdrawCompanyRequestAction: vi.fn() }));
vi.mock("@/components/shell/page-header", () => ({ PageHeader: ({ title, back }: { title: string; back?: { href: string } }) => <header data-shell-header data-back={back?.href}>{title}</header> }));

import RequestCompanyPage from "./page";

const USER = { id: "u1", name: "Van", email: "van@example.com" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireSignedIn.mockResolvedValue({ kind: "member", user: USER });
  mocks.card.mockResolvedValue(null);
  mocks.standing.mockResolvedValue(null);
  mocks.upgrade.mockResolvedValue(null);
});

describe("/request-company", () => {
  it("guards with requireSignedIn, coming back here after sign-in, and reads only that person's own rows", async () => {
    render(await RequestCompanyPage({ searchParams: Promise.resolve({}) }));
    expect(mocks.requireSignedIn).toHaveBeenCalledWith("/request-company");
    expect(mocks.card).toHaveBeenCalledWith("u1");
    expect(mocks.standing).toHaveBeenCalledWith("u1");
  });

  it("shows the form in the shell's page for a member, with Account as the way back", async () => {
    render(await RequestCompanyPage({ searchParams: Promise.resolve({}) }));
    expect(document.querySelector("[data-shell-header]")).toHaveTextContent("Request a company");
    expect(document.querySelector("[data-shell-header]")).toHaveAttribute("data-back", "/account");
    expect(screen.getByLabelText("Company name")).toBeInTheDocument();
  });

  it("draws the bare card, with its own heading and a way back, for a person with no store", async () => {
    mocks.requireSignedIn.mockResolvedValue({ kind: "no-store", user: USER });
    render(await RequestCompanyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole("heading", { level: 1, name: "Request a company" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/welcome");
    expect(screen.getByLabelText("Company name")).toBeInTheDocument();
  });

  it("shows only the waiting request, with Withdraw, while one is pending", async () => {
    mocks.card.mockResolvedValue({ id: "r1", name: "Acme", status: "pending", reason: null, thread: null });
    render(await RequestCompanyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/Your request for/)).toHaveTextContent("Acme");
    expect(screen.getByRole("button", { name: "Withdraw" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Company name")).toBeNull();
  });

  it("shows a rejection above the form, with Ask Liminal Bloom and no Request again link", async () => {
    mocks.card.mockResolvedValue({ id: "r1", name: "Acme", status: "rejected", reason: "Not verified", thread: null });
    render(await RequestCompanyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/didn't approve/)).toHaveTextContent("Not verified");
    expect(screen.getByRole("link", { name: "Ask Liminal Bloom" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Request again" })).toBeNull();
    expect(screen.getByLabelText("Company name")).toBeInTheDocument();
  });

  it("tells an owner to hand the company off first, with a link to Ownership, and no form", async () => {
    mocks.standing.mockResolvedValue({ id: "c", name: "Globex", role: "owner" });
    render(await RequestCompanyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText(/You own Globex\. Hand it to a corporate admin first\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to Ownership" })).toHaveAttribute("href", "/company#ownership");
    expect(screen.queryByLabelText("Company name")).toBeNull();
  });

  it("gives a person in a company the form that asks before sending", async () => {
    mocks.standing.mockResolvedValue({ id: "c", name: "Globex", role: "corporate_admin" });
    render(await RequestCompanyPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByLabelText("Company name")).toBeInTheDocument();
  });

  describe("upgrade mode (?store=)", () => {
    const upgradePage = async () => render(await RequestCompanyPage({ searchParams: Promise.resolve({ store: "s1" }) }));

    it("titles the page for the store, prefills its name as the company, and says what happens", async () => {
      mocks.upgrade.mockResolvedValue({ name: "Downtown", block: null });
      await upgradePage();
      expect(mocks.requireSignedIn).toHaveBeenCalledWith("/request-company?store=s1");
      expect(mocks.upgrade).toHaveBeenCalledWith("u1", "s1");
      expect(document.querySelector("[data-shell-header]")).toHaveTextContent("Make Downtown a company");
      expect(screen.getByLabelText("Company name")).toHaveValue("Downtown");
      expect(screen.getByText(/Downtown becomes your company's first store\. Everyone keeps their role\./)).toBeInTheDocument();
      expect(screen.getByText("You'll be the company owner, which needs two-step sign-in.")).toBeInTheDocument();
    });

    it("shows the refusal line instead of the form, naming the people elsewhere", async () => {
      mocks.upgrade.mockResolvedValue({ name: "Downtown", block: { reason: "member-elsewhere", names: ["Sam Lee", "Jo Park"], more: 0 } });
      await upgradePage();
      expect(screen.getByText("2 people in this store belong to another company: Sam Lee, Jo Park. Remove them first.")).toBeInTheDocument();
      expect(screen.queryByLabelText("Company name")).toBeNull();
    });

    it("says the store is paused", async () => {
      mocks.upgrade.mockResolvedValue({ name: "Downtown", block: { reason: "paused" } });
      await upgradePage();
      expect(screen.getByText(/This store is paused/)).toBeInTheDocument();
      expect(screen.queryByLabelText("Company name")).toBeNull();
    });

    it("sends a person who still needs two-step sign-in to set it up first, with no form", async () => {
      mocks.requireSignedIn.mockResolvedValue({ kind: "needs-two-factor", user: USER });
      mocks.upgrade.mockResolvedValue({ name: "Downtown", block: null });
      await upgradePage();
      expect(screen.getByText(/Set up two-step sign-in/)).toBeInTheDocument();
      expect(screen.queryByLabelText("Company name")).toBeNull();
    });

    it("says an owner already owns a company", async () => {
      mocks.upgrade.mockResolvedValue({ name: "Downtown", block: { reason: "owner" } });
      await upgradePage();
      expect(screen.getByText("You already own a company.")).toBeInTheDocument();
    });

    it("shows the waiting request, not a refusal, while one is pending", async () => {
      mocks.upgrade.mockResolvedValue({ name: "Downtown", block: null });
      mocks.card.mockResolvedValue({ id: "r1", name: "Downtown", status: "pending", reason: null, thread: null });
      await upgradePage();
      expect(screen.getByRole("button", { name: "Withdraw" })).toBeInTheDocument();
    });

    it("ignores a store that is not the person's own and shows the plain form", async () => {
      await upgradePage();
      expect(document.querySelector("[data-shell-header]")).toHaveTextContent("Request a company");
      expect(screen.getByLabelText("Company name")).toHaveValue("");
    });
  });
});
