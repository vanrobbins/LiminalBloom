import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  holder: vi.fn(async () => ({ id: "u1", name: "Van", email: "v@example.com" })),
  agree: vi.fn(async () => true),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/lib/current-member", () => ({ requireAccountHolder: mocks.holder }));
vi.mock("@/lib/legal/agree", () => ({ agreeToCurrentTerms: mocks.agree }));

import { agreeAction } from "./actions";

const form = (next?: string) => {
  const data = new FormData();
  if (next !== undefined) data.set("next", next);
  return data;
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SCHEDULE_APP_URL", "http://localhost:3001");
});

describe("agreeAction", () => {
  it("writes for the signed-in person only and returns to a safe path", async () => {
    await expect(agreeAction(form("/products"))).rejects.toThrow("redirect:/products");
    expect(mocks.agree).toHaveBeenCalledWith("u1");
  });

  it("returns to the schedule app's own origin", async () => {
    await expect(agreeAction(form("http://localhost:3001/s/abc"))).rejects.toThrow("redirect:http://localhost:3001/s/abc");
  });

  it("goes Home for no next, another site, a sign-in page or /agree itself", async () => {
    for (const next of [undefined, "", "https://evil.example", "//evil.example", "/sign-in", "/agree", "/agree?next=/x"]) {
      await expect(agreeAction(form(next)), String(next)).rejects.toThrow("redirect:/home");
    }
  });
});
