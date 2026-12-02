import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { ProductFit } from "@/lib/planograms/types";

const actions = vi.hoisted(() => ({ pickerSearch: vi.fn() }));
vi.mock("@/app/(app)/planograms/actions", () => actions);

import { LibraryPanel } from "./library-panel";

const fit = { folded: { columns: 2, rows: 1 }, side_hung: { columns: 2, rows: 1 }, face_out: { columns: 2, rows: 1 } };
const tee: ProductFit = { id: "tee", name: "Pocket Tee", styleNumber: "PT-1", footprints: fit };
const shirt: ProductFit = { id: "shirt", name: "Linen shirt", styleNumber: "LS-1", footprints: fit };

function Harness({ onPlace = () => {}, onHide = () => {} }: { onPlace?: (p: ProductFit) => void; onHide?: () => void }) {
  const [armed, setArmed] = useState<ProductFit | null>(null);
  return <LibraryPanel searchRef={null} armed={armed} onArm={setArmed} onPlace={onPlace} onHide={onHide} error={null} />;
}

describe("LibraryPanel", () => {
  beforeEach(() => actions.pickerSearch.mockReset().mockResolvedValue([tee, shirt]));

  it("lists products A to Z before anything is typed, under a Products heading", async () => {
    render(<Harness />);
    expect(await screen.findByRole("button", { name: /Pocket Tee/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Products" })).toBeInTheDocument();
    expect(actions.pickerSearch).toHaveBeenCalledWith("");
  });

  it("searches with the same action after the debounce", async () => {
    render(<Harness />);
    await screen.findByRole("button", { name: /Pocket Tee/ });
    actions.pickerSearch.mockResolvedValue([shirt]);
    await userEvent.setup().type(screen.getByLabelText("Find a product"), "lin");
    await waitFor(() => expect(actions.pickerSearch).toHaveBeenCalledWith("lin"));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Pocket Tee/ })).toBeNull());
  });

  it("a click arms the row, says so, and a second click disarms it; placing does not happen", async () => {
    const onPlace = vi.fn();
    const user = userEvent.setup();
    render(<Harness onPlace={onPlace} />);
    const row = await screen.findByRole("button", { name: /Linen shirt/ });
    await user.click(row);
    expect(row).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Click an open spot for Linen shirt · Esc to cancel");
    await user.click(row);
    expect(row).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("status")).toBeNull();
    expect(onPlace).not.toHaveBeenCalled();
  });

  it("arming another row moves the arm", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(await screen.findByRole("button", { name: /Linen shirt/ }));
    await user.click(screen.getByRole("button", { name: /Pocket Tee/ }));
    expect(screen.getByRole("button", { name: /Pocket Tee/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Linen shirt/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("Enter places the product", async () => {
    const onPlace = vi.fn();
    const user = userEvent.setup();
    render(<Harness onPlace={onPlace} />);
    (await screen.findByRole("button", { name: /Linen shirt/ })).focus();
    await user.keyboard("{Enter}");
    expect(onPlace).toHaveBeenCalledWith(shirt);
  });

  it("a double-click places the product", async () => {
    const onPlace = vi.fn();
    render(<Harness onPlace={onPlace} />);
    await userEvent.setup().dblClick(await screen.findByRole("button", { name: /Pocket Tee/ }));
    expect(onPlace).toHaveBeenCalledWith(tee);
  });

  it("Hide products calls onHide", async () => {
    const onHide = vi.fn();
    render(<Harness onHide={onHide} />);
    await userEvent.setup().click(screen.getByRole("button", { name: "Hide products" }));
    expect(onHide).toHaveBeenCalledOnce();
  });
});
