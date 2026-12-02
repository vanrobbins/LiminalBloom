import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const switchStore = vi.hoisted(() => vi.fn(async () => ({ status: "switched" })));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/app/(app)/switch-store-actions", () => ({ switchStore }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import { SwitchStoreCard } from "./switch-store-card";

describe("SwitchStoreCard", () => {
  it("names the store and switches on the button, then reloads", async () => {
    render(<SwitchStoreCard activeStoreId="a" store={{ id: "b", name: "Downtown" }} />);
    expect(screen.getByText(/This planogram is in/)).toHaveTextContent("This planogram is in Downtown.");
    expect(switchStore).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Switch to Downtown" }));
    expect(switchStore).toHaveBeenCalledWith("b");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });
});
