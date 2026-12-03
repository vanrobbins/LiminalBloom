import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RolesIntro } from "./roles-intro";

describe("RolesIntro on the company screen", () => {
  it("says View only to someone who cannot edit, and nothing to someone who can", () => {
    const { rerender } = render(<RolesIntro wide={{ canEdit: false, stores: 3 } as never} />);
    expect(screen.getByText("View only")).toBeInTheDocument();
    rerender(<RolesIntro wide={{ canEdit: true, stores: 3 } as never} />);
    expect(screen.queryByText("View only")).toBeNull();
  });
});
