import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PrintLink, PrintViewProvider, useReportDraftView } from "./print-link";

function Screen({ draft }: { draft: boolean }) {
  useReportDraftView(draft);
  return null;
}
const href = () => screen.getByRole("link", { name: "Print" }).getAttribute("href");

describe("Print link on Planogram Detail", () => {
  it("prints the published planogram when the published view is showing", () => {
    render(
      <PrintViewProvider>
        <PrintLink fixtureId="fx" />
        <Screen draft={false} />
      </PrintViewProvider>,
    );
    expect(href()).toBe("/print/planograms/fx");
  });

  it("prints the draft when the draft view is showing, and follows the switch", () => {
    const tree = (draft: boolean) => (
      <PrintViewProvider>
        <PrintLink fixtureId="fx" />
        <Screen draft={draft} />
      </PrintViewProvider>
    );
    const { rerender } = render(tree(true));
    expect(href()).toBe("/print/planograms/fx?draft");
    act(() => rerender(tree(false)));
    expect(href()).toBe("/print/planograms/fx");
  });

  it("prints the past version on screen, never the draft", () => {
    render(
      <PrintViewProvider>
        <PrintLink fixtureId="fx" pastVersion={3} />
        <Screen draft={true} />
      </PrintViewProvider>,
    );
    expect(href()).toBe("/print/planograms/fx?version=3");
  });
});
