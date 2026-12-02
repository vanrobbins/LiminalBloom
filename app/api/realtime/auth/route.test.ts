// The token route with the session, the fixture lookup and the token signer stood in: who gets which access
// to which room, and that every refusal is a bare 403.

import { beforeEach, describe, expect, it, vi } from "vitest";

const STORE = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const FIXTURE = "33333333-3333-4333-8333-333333333333";

const mocks = vi.hoisted(() => ({
  member: { current: {} as Record<string, unknown> },
  issueToken: vi.fn(),
  fixtureInStore: vi.fn(),
  fixtureInReview: vi.fn(),
  touchLastSeen: vi.fn(),
}));
vi.mock("@/lib/current-member", async (original) => ({ ...(await original<object>()), getCurrentMember: async () => mocks.member.current }));
vi.mock("@/lib/realtime/server", () => ({ issueToken: mocks.issueToken }));
vi.mock("./fixture", () => ({ fixtureInStore: mocks.fixtureInStore, fixtureInReview: mocks.fixtureInReview }));
vi.mock("@/lib/presence/last-seen", () => ({ touchLastSeen: mocks.touchLastSeen }));

const { POST } = await import("./route");

const ORIGIN = "http://localhost:3000";
const asMember = (switches: string[]) => {
  mocks.member.current = { kind: "member", activeStoreId: STORE, switches, user: { id: "u1", name: "Ada Lovelace", email: "ada@example.com" } };
};
const post = (body: unknown, origin: string | null = ORIGIN, extra: Record<string, string> = {}) =>
  POST(
    new Request(`${ORIGIN}/api/realtime/auth`, {
      method: "POST",
      headers: origin ? { origin, "content-type": "application/json", ...extra } : { "content-type": "application/json", ...extra },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
const planogram = `planogram:${STORE}:${FIXTURE}`;

async function expectRefused(response: Response) {
  expect(response.status).toBe(403);
  expect(await response.text()).toBe("");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.issueToken.mockResolvedValue({ status: 200, body: '{"token":"t"}' });
  mocks.fixtureInStore.mockResolvedValue(true);
  mocks.fixtureInReview.mockResolvedValue(false);
  mocks.touchLastSeen.mockResolvedValue(undefined);
  asMember(["view"]);
});

describe("POST /api/realtime/auth", () => {
  it("refuses a signed-out caller", async () => {
    mocks.member.current = { kind: "signed-out" };
    await expectRefused(await post({ room: planogram }));
    expect(mocks.issueToken).not.toHaveBeenCalled();
  });

  it("refuses a bad body or a room that does not parse", async () => {
    for (const body of ["not json", {}, { room: 5 }, { room: "x".repeat(121) }, { room: "store:nope" }, { room: `planogram:${STORE}` }, { room: `thing:${STORE}` }]) {
      await expectRefused(await post(body));
    }
    expect(mocks.issueToken).not.toHaveBeenCalled();
  });

  it("refuses a missing or foreign origin", async () => {
    await expectRefused(await post({ room: planogram }, null));
    await expectRefused(await post({ room: planogram }, "https://evil.example"));
    expect(mocks.issueToken).not.toHaveBeenCalled();
  });

  it("refuses a room of another store", async () => {
    await expectRefused(await post({ room: `store:${OTHER}` }));
    await expectRefused(await post({ room: `planogram:${OTHER}:${FIXTURE}` }));
    expect(mocks.issueToken).not.toHaveBeenCalled();
  });

  it("refuses someone without the view switch, even a drafter", async () => {
    asMember(["planograms.draft"]);
    await expectRefused(await post({ room: planogram }));
    expect(mocks.issueToken).not.toHaveBeenCalled();
  });

  it("refuses a fixture that is not in the store", async () => {
    mocks.fixtureInStore.mockResolvedValue(false);
    await expectRefused(await post({ room: planogram }));
    expect(mocks.issueToken).not.toHaveBeenCalled();
  });

  it("gives a viewer read access to a planogram room", async () => {
    const response = await post({ room: planogram });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ token: "t" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.issueToken).toHaveBeenCalledWith({ userId: "u1", name: "Ada Lovelace", initials: "A" }, planogram, "read");
    expect(mocks.touchLastSeen).toHaveBeenCalledWith("u1");
  });

  it("gives a drafter write access to a planogram room", async () => {
    asMember(["view", "planograms.draft"]);
    await post({ room: planogram });
    expect(mocks.issueToken).toHaveBeenCalledWith(expect.anything(), planogram, "write");
  });

  it("gives a drafter read access while the planogram waits for review, and write once it does not", async () => {
    asMember(["view", "planograms.draft"]);
    mocks.fixtureInReview.mockResolvedValue(true);
    await post({ room: planogram });
    expect(mocks.fixtureInReview).toHaveBeenCalledWith(STORE, FIXTURE);
    expect(mocks.issueToken).toHaveBeenLastCalledWith(expect.anything(), planogram, "read");
    mocks.fixtureInReview.mockResolvedValue(false);
    await post({ room: planogram });
    expect(mocks.issueToken).toHaveBeenLastCalledWith(expect.anything(), planogram, "write");
  });

  it("gives a drafter only read access to the store room", async () => {
    asMember(["view", "planograms.draft"]);
    const response = await post({ room: `store:${STORE}` });
    expect(response.status).toBe(200);
    expect(mocks.issueToken).toHaveBeenCalledWith(expect.anything(), `store:${STORE}`, "read");
    expect(mocks.fixtureInStore).not.toHaveBeenCalled();
  });

  it("still answers when the last-seen write fails", async () => {
    mocks.touchLastSeen.mockRejectedValue(new Error("db down"));
    expect((await post({ room: planogram })).status).toBe(200);
  });

  it("compares the Origin host with x-forwarded-host, else host", async () => {
    expect((await post({ room: planogram }, "https://app.example.com", { "x-forwarded-host": "app.example.com", host: "internal:3000" })).status).toBe(200);
    expect((await post({ room: planogram }, "https://app.example.com", { host: "app.example.com" })).status).toBe(200);
    await expectRefused(await post({ room: planogram }, "https://app.example.com", { "x-forwarded-host": "other.example.com", host: "app.example.com" }));
    await expectRefused(await post({ room: planogram }, "https://app.example.com", { host: "internal:3000" }));
  });

  it("never passes on the signer's own status or body: a bare 502", async () => {
    mocks.issueToken.mockResolvedValue({ status: 500, body: '{"error":"secret detail"}' });
    const response = await post({ room: planogram });
    expect(response.status).toBe(502);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
});
