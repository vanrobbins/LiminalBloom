import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { LinkChoice, Person } from "@/lib/tasks/types";

import { LinkPicker } from "./link-picker";
import { PersonPicker } from "./person-picker";

const people: Person[] = [
  { userId: "u2", name: "Ana Brown" },
  { userId: "u1", name: "Sam Lee" },
  { userId: "u3", name: "Zed Young" },
];
const choices: LinkChoice[] = [
  { planogramId: "p1", fixtureId: "f1", name: "Table 1", publishedVersion: 4, dueDate: null, adjustmentId: "a1" },
  { planogramId: "p2", fixtureId: "f2", name: "Rack 2", publishedVersion: null, dueDate: null, adjustmentId: null },
];

describe("PersonPicker", () => {
  it("shows Nobody yet, then offers the viewer first as You, then the rest", async () => {
    render(<PersonPicker people={people} viewerId="u1" value={null} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Assigned to Nobody yet" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Assigned to/ }));
    const list = within(await screen.findByRole("list", { name: "Assigned to" }));
    expect(list.getAllByRole("button").map((b) => b.textContent)).toEqual(["Nobody yet", "You (Sam Lee)", "Ana Brown", "Zed Young"]);
  });

  it("filters by what is typed, picks a person and closes", async () => {
    const onChange = vi.fn();
    render(<PersonPicker people={people} viewerId="u1" value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Assigned to/ }));
    await userEvent.type(await screen.findByRole("searchbox", { name: "Search" }), "zed");
    const rows = screen.getAllByRole("button", { pressed: false });
    await userEvent.click(rows.find((b) => b.textContent === "Zed Young")!);
    expect(onChange).toHaveBeenCalledWith("u3");
    expect(screen.queryByRole("list", { name: "Assigned to" })).not.toBeInTheDocument();
  });

  it("makes every row at least 44 px", async () => {
    render(<PersonPicker people={people} viewerId="u1" value="u2" onChange={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Assigned to/ }));
    for (const row of within(await screen.findByRole("list", { name: "Assigned to" })).getAllByRole("button")) expect(row.className).toContain("min-h-11");
  });

  it("names a saved assignee who is no longer in the list", () => {
    render(<PersonPicker people={people} viewerId="u1" value="gone" onChange={vi.fn()} savedName="Old Hand" />);
    expect(screen.getByRole("button", { name: "Assigned to Old Hand" })).toBeInTheDocument();
  });

  it("can set it back to Nobody yet", async () => {
    const onChange = vi.fn();
    render(<PersonPicker people={people} viewerId="u1" value="u2" onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Assigned to/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Nobody yet" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});

describe("LinkPicker", () => {
  it("lists Nothing linked and each planogram, searchable", async () => {
    render(<LinkPicker choices={choices} value={null} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "For Nothing linked" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^For/ }));
    const list = await screen.findByRole("list", { name: "For" });
    expect(within(list).getAllByRole("button").map((b) => b.textContent)).toEqual(["Nothing linked", "Table 1", "Rack 2"]);
    await userEvent.type(screen.getByRole("searchbox", { name: "Search" }), "rack");
    expect(within(screen.getByRole("list", { name: "For" })).getAllByRole("button").map((b) => b.textContent)).toEqual(["Rack 2"]);
  });

  it("links a planogram without a Quick Adjust straight away", async () => {
    const onChange = vi.fn();
    render(<LinkPicker choices={choices} value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /^For/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Rack 2" }));
    expect(onChange).toHaveBeenCalledWith({ planogramId: "p2", adjustmentId: null });
  });

  it("asks The planogram or Its Quick Adjust when there is one", async () => {
    const onChange = vi.fn();
    render(<LinkPicker choices={choices} value={null} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /^For/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Table 1" }));
    expect(onChange).not.toHaveBeenCalled();
    const kinds = within(await screen.findByRole("list", { name: "Table 1" }));
    expect(kinds.getAllByRole("button").map((b) => b.textContent)).toEqual(["The planogram", "Its Quick Adjust"]);
    await userEvent.click(kinds.getByRole("button", { name: "Its Quick Adjust" }));
    expect(onChange).toHaveBeenCalledWith({ planogramId: "p1", adjustmentId: "a1" });
  });

  it("names the current link as the For field does", () => {
    const { unmount } = render(<LinkPicker choices={choices} value={{ planogramId: "p1", adjustmentId: null }} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "For Planogram: Table 1" })).toBeInTheDocument();
    unmount();
    render(<LinkPicker choices={choices} value={{ planogramId: "p1", adjustmentId: "a1" }} onChange={vi.fn()} />);
    expect(screen.getByRole("button", { name: "For Quick Adjust: Table 1" })).toBeInTheDocument();
  });
});
