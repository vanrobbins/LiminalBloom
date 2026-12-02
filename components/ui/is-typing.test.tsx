import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { isTyping } from "./is-typing";

describe("isTyping", () => {
  it("is true in a field, an editable element, a dialog and an open menu", () => {
    const { container } = render(
      <div>
        <input data-t="input" />
        <textarea data-t="area" />
        <select data-t="select" />
        <div contentEditable data-t="editable" />
        <div role="dialog">
          <button data-t="in-dialog">x</button>
        </div>
        <div role="menu">
          <button data-t="in-menu">m</button>
        </div>
        <div role="alertdialog">
          <button data-t="in-alert">a</button>
        </div>
        <button data-t="plain">y</button>
      </div>,
    );
    const at = (name: string) => container.querySelector(`[data-t="${name}"]`);
    for (const name of ["input", "area", "select", "editable", "in-dialog", "in-menu", "in-alert"]) expect(isTyping(at(name)), name).toBe(true);
    expect(isTyping(at("plain"))).toBe(false);
  });

  it("is false for nothing and for the window", () => {
    expect(isTyping(null)).toBe(false);
    expect(isTyping(window)).toBe(false);
  });
});
