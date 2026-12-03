import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { fixture, store, zone } from "@/lib/layout/test-layouts";

import { EditorSheets } from "./editor-sheets";

describe("EditorSheets peek title", () => {
  it("names the selection in the title row, beside the Close", () => {
    const layout = { ...store(), zones: [zone()], fixtures: [fixture()] };
    render(
      <EditorSheets
        layout={layout}
        selection={["zone-a"]}
        issues={[]}
        storeId="s"
        dispatch={vi.fn()}
        listOpen={false}
        onListOpenChange={vi.fn()}
        properties={<p>Zone body</p>}
      />,
    );
    expect(screen.getAllByRole("heading", { name: "Front tables" })).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Selected" })).toBeNull();
    expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
  });
});
