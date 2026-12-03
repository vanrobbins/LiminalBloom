import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { PersonRow } from "@/lib/access/people-view";

import { PersonListItem } from "./person-row";

const person = { memberId: "m1", name: "Ana", email: "a.very.long.address@example-company.co.uk", roleName: "Visual Merchandising Manager", canAct: true, isYou: false } as unknown as PersonRow;

describe("PersonListItem", () => {
  it("lets the name column keep a readable width and drops the role label under it on a phone", () => {
    const { container } = render(<PersonListItem person={person} onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    expect(container.querySelector("[data-person-main]")).toHaveClass("min-w-[12ch]");
    expect(container.querySelector("[data-person-role]")).toHaveClass("max-md:basis-full");
  });
});
