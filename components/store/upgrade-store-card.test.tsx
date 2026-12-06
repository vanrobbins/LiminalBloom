import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { UpgradeStoreCard } from "./upgrade-store-card";

describe("UpgradeStoreCard", () => {
  it("links to the upgrade request for this store", () => {
    render(<UpgradeStoreCard storeId="s1" />);
    expect(screen.getByRole("link", { name: "Make this store a company" })).toHaveAttribute("href", "/request-company?store=s1");
  });
});
