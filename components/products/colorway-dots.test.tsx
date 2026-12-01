import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ColorwayDots, type Dot } from "./colorway-dots";

const dot = (id: string, color: string, carried?: boolean): Dot => ({ id, color, swatch: null, ...(carried === undefined ? {} : { carried }) });
const seven = ["Navy", "Black", "Olive", "Tan", "Red", "Blush", "Sage"].map((c, i) => dot(`c${i}`, c));

describe("ColorwayDots", () => {
  it("names each dot by its colour and marks the selected one", () => {
    render(<ColorwayDots dots={[dot("a", "Navy"), dot("b", "Olive")]} selectedId="b" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Navy" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Olive" })).toHaveAttribute("aria-pressed", "true");
  });

  it("calls back with the dot's id", async () => {
    const onSelect = vi.fn();
    render(<ColorwayDots dots={[dot("a", "Navy"), dot("b", "Olive")]} selectedId="a" onSelect={onSelect} />);
    await userEvent.click(screen.getByRole("button", { name: "Olive" }));
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("shows six, then +N more, which opens the rest", async () => {
    render(<ColorwayDots dots={seven} selectedId="c0" onSelect={vi.fn()} />);
    expect(screen.getAllByRole("button", { name: /^(Navy|Black|Olive|Tan|Red|Blush)$/ })).toHaveLength(6);
    expect(screen.queryByRole("button", { name: "Sage" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "+1 more" }));
    expect(screen.getByRole("button", { name: "Sage" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /more/ })).toBeNull();
  });

  it("keeps a selected colorway past the sixth in view", () => {
    render(<ColorwayDots dots={seven} selectedId="c6" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Sage" })).toHaveAttribute("aria-pressed", "true");
  });

  it("draws an uncarried colorway hollow", () => {
    render(<ColorwayDots dots={[dot("a", "Navy", true), dot("b", "Olive", false)]} selectedId="a" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Olive" })).toHaveAttribute("data-hollow", "true");
    expect(screen.getByRole("button", { name: "Navy" })).not.toHaveAttribute("data-hollow");
  });

  it("gives every dot a 44 px hit area", () => {
    render(<ColorwayDots dots={[dot("a", "Navy")]} selectedId="a" onSelect={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Navy" }).className).toContain("size-11");
  });
});
