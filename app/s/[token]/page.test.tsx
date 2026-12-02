import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import SharedNotFound from "./not-found";

const m = vi.hoisted(() => ({ headers: vi.fn(), look: vi.fn(), touch: vi.fn(), view: vi.fn() }));
vi.mock("next/headers", () => ({ headers: m.headers }));
vi.mock("@/lib/share/lookup", () => ({ lookShareLink: m.look, touchShareLink: m.touch }));
vi.mock("@/lib/share/shared-view", () => ({ sharedPlanogram: m.view }));
vi.mock("@/lib/store-settings", () => ({ storeTimezone: vi.fn(async () => "UTC") }));
vi.mock("@/components/planograms/shared-planogram-view", () => ({ SharedPlanogramView: () => <div>planogram</div> }));

const { default: SharedPage } = await import("./page");

const TOKEN = "a".repeat(43);
const open = (headers: Record<string, string> = {}) => {
  m.headers.mockResolvedValue(new Headers(headers));
  return SharedPage({ params: Promise.resolve({ token: TOKEN }) });
};

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
  m.look.mockResolvedValue(null);
  m.touch.mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("shared page's ended view", () => {
  it("says the link has ended, with no hint why", () => {
    render(<SharedNotFound />);
    expect(screen.getByText("This link has ended or was turned off. Ask the person who shared it for a new one.")).toBeInTheDocument();
  });
});

describe("shared page's gate", () => {
  it("shows the ended page when the gate header is missing or wrong, before any lookup", async () => {
    vi.stubEnv("SHARE_GATE_SECRET", "k");
    await expect(open()).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    await expect(open({ "x-share-gate": "nope" })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    expect(m.look).not.toHaveBeenCalled();
    expect(m.view).not.toHaveBeenCalled();
  });

  it("renders the unavailable notice, with no lookup, in production without a secret", async () => {
    vi.stubEnv("SHARE_GATE_SECRET", "");
    vi.stubEnv("VERCEL_ENV", "production");
    render(await open());
    expect(screen.getByText("Sharing is unavailable right now.")).toBeInTheDocument();
    expect(m.look).not.toHaveBeenCalled();
  });

  it("runs the lookup when the secret matches", async () => {
    vi.stubEnv("SHARE_GATE_SECRET", "k");
    await expect(open({ "x-share-gate": "k" })).rejects.toMatchObject({ digest: expect.stringContaining("404") });
    expect(m.look).toHaveBeenCalledWith(TOKEN);
  });
});
