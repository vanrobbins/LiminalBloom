import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OutlineSetup } from "./outline-setup";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

beforeEach(() => push.mockReset());

describe("OutlineSetup exit", () => {
  it("closing leaves for the layout by default", async () => {
    render(<OutlineSetup dispatch={vi.fn()} />);
    await userEvent.keyboard("{Escape}");
    expect(push).toHaveBeenCalledWith("/layout");
  });

  it("closing leaves for /setup when opened from the setup list", async () => {
    render(<OutlineSetup dispatch={vi.fn()} exitTo="/setup" />);
    await userEvent.keyboard("{Escape}");
    expect(screen.getByRole("dialog", { hidden: true })).toBeTruthy();
    expect(push).toHaveBeenCalledWith("/setup");
  });
});
