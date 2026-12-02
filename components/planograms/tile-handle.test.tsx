import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { Gestures } from "./grid-units";
import { TileHandle } from "./tile-handle";

const gestures = { start: () => vi.fn(), handlers: {} } as unknown as Gestures;
const rect = { x: 2, y: 2, width: 2, height: 4 };
const bounds = { width: 12, height: 12 };

describe("TileHandle target", () => {
  it("is a plain 44 px box at full size, with no extension", () => {
    const { container } = render(<TileHandle edge="right" rect={rect} bounds={bounds} gestures={gestures} />);
    const handle = container.querySelector<HTMLElement>("[data-handle]")!;
    expect(handle.className).not.toContain("before:");
    expect(handle.style.getPropertyValue("--bx")).toBe("");
  });

  it("keeps a 44 px target on the same anchor when shrunk beside a disc (F-P3)", () => {
    const { container } = render(<TileHandle edge="left" rect={rect} bounds={bounds} gestures={gestures} size={30} />);
    const handle = container.querySelector<HTMLElement>("[data-handle]")!;
    expect(handle.style.width).toBe("30px");
    expect(handle.className).toContain("before:size-11");
    // The left handle's box ends on the edge (origin -1, -0.5): the extension grows 14 px further out and 7 up and down.
    expect(handle.style.getPropertyValue("--bx")).toBe("-14px");
    expect(handle.style.getPropertyValue("--by")).toBe("-7px");
  });
});
