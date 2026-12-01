import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock("./actions", () => ({ renameStoreAction: vi.fn(), saveTimezoneAction: vi.fn() }));

import { StoreDetails, groupsText } from "./store-details";

const DETAILS = { name: "Pioneer Place", zone: "America/Los_Angeles", version: 1 };

describe("StoreDetails", () => {
  it("holds the two forms for someone who can change them, with no Save button and no reason line", () => {
    render(<StoreDetails {...DETAILS} canManage />);
    expect(screen.getByRole("region", { name: "Store details" })).toBeInTheDocument();
    expect(screen.getByLabelText("Store name")).toHaveValue("Pioneer Place");
    expect(screen.getByRole("button", { name: /^Time zone/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
    expect(screen.queryByText("Your role can't change these.")).toBeNull();
    // The time zone keeps its whole hint (spec: the forms keep their existing hints).
    expect(screen.getByText(/show in your own device.s time/)).toBeInTheDocument();
  });

  it("is a name and zone list and one reason for someone who cannot", () => {
    render(<StoreDetails {...DETAILS} canManage={false} />);
    expect(screen.queryByLabelText("Store name")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Time zone/ })).toBeNull();
    expect(screen.getByText("Name").nextElementSibling).toHaveTextContent("Pioneer Place");
    expect(screen.getByText("Time zone").nextElementSibling).toHaveTextContent(/Pacific/);
    expect(screen.getByRole("button", { name: "What's store time?" })).toBeInTheDocument();
    expect(screen.getAllByText("Your role can't change these.")).toHaveLength(1);
  });
});

describe("StoreDetails, part of a company", () => {
  it("names the company and region on one line under the heading, linking to /company for a company person", () => {
    render(<StoreDetails {...DETAILS} canManage={false} partOf={{ company: "Acme", region: "North", href: "/company" }} />);
    const link = screen.getByRole("link", { name: "Acme" });
    expect(link).toHaveAttribute("href", "/company");
    expect(link.parentElement).toHaveTextContent("Part of Acme · North");
  });

  it("is plain text for a store staff member, with no region when the store has none", () => {
    render(<StoreDetails {...DETAILS} canManage={false} partOf={{ company: "Acme", region: null, href: null }} />);
    expect(screen.queryByRole("link", { name: "Acme" })).toBeNull();
    expect(screen.getByText("Acme").closest("p")).toHaveTextContent(/^Part of Acme$/);
  });

  it("has no line for a standalone store", () => {
    render(<StoreDetails {...DETAILS} canManage={false} />);
    expect(screen.queryByText(/^Part of/)).toBeNull();
  });
});

describe("StoreDetails, volume and climate", () => {
  it("says the volume and where the climate comes from, read-only for everyone", () => {
    render(<StoreDetails {...DETAILS} canManage groups={{ volume: "High", climate: "cold", climateOverridden: false, regionName: "West" }} />);
    expect(screen.getByText("Volume: High · Climate: Cold (from West)")).toBeInTheDocument();
  });

  it("says when the climate is the store's own, and shows nothing for a standalone store", () => {
    expect(groupsText({ volume: null, climate: "hot", climateOverridden: true, regionName: "West" })).toBe("Volume: None · Climate: Hot (set for this store)");
    render(<StoreDetails {...DETAILS} canManage={false} />);
    expect(screen.queryByText(/Volume:/)).toBeNull();
  });
});
