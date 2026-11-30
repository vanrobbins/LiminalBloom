// The shared own status: a choice made in one tab reaches the person's other tabs through the "lb-status" channel,
// and only a newer choice replaces the one held.

import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OwnStatusProvider, useOwnStatus } from "./own-status";

const channels = new Set<FakeChannel>();
class FakeChannel {
  onmessage: ((e: MessageEvent) => void) | null = null;
  constructor(public name: string) {
    channels.add(this);
  }
  postMessage(data: unknown) {
    for (const c of channels) if (c !== this && c.name === this.name) c.onmessage?.({ data } as MessageEvent);
  }
  close() {
    channels.delete(this);
  }
}

type Seen = ReturnType<typeof useOwnStatus>;
function tab(initial = { status: "online" as const, statusText: null as string | null }) {
  const ref: { current: Seen } = { current: null };
  function Probe() {
    ref.current = useOwnStatus();
    return null;
  }
  render(
    <OwnStatusProvider initial={initial}>
      <Probe />
    </OwnStatusProvider>,
  );
  return ref;
}

beforeEach(() => {
  channels.clear();
  vi.stubGlobal("BroadcastChannel", FakeChannel);
});
afterEach(() => vi.unstubAllGlobals());

describe("OwnStatusProvider", () => {
  it("starts at the saved time the server gave, else at 0 (never the browser's clock)", () => {
    expect(tab({ status: "dnd", statusText: null, statusAt: 123 } as never).current!.statusAt).toBe(123);
    expect(tab().current!.statusAt).toBe(0);
  });

  it("hands a choice to the person's other tabs at once", () => {
    const one = tab();
    const two = tab();
    act(() => one.current!.setOwn({ status: "dnd", statusText: "focus" }, 5000));
    expect(two.current!.own).toEqual({ status: "dnd", statusText: "focus" });
    expect(two.current!.statusAt).toBe(5000);
  });

  it("uses the server's saved time, so a browser clock far behind still outranks an older loaded tab", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000); // this browser's clock is far behind the server's
    const one = tab({ status: "online", statusText: null, statusAt: 0 } as never);
    const two = tab({ status: "away", statusText: null, statusAt: 50_000 } as never);
    act(() => one.current!.setOwn({ status: "dnd", statusText: "focus" }, 90_000));
    expect(one.current!.statusAt).toBe(90_000);
    expect(two.current!.own.status).toBe("dnd");
    expect(two.current!.statusAt).toBe(90_000);
    vi.mocked(Date.now).mockRestore();
  });

  it("ignores a choice older than the one it holds, and a malformed one", () => {
    const one = tab();
    const two = tab({ status: "away", statusText: null, statusAt: Date.now() + 60_000 } as never);
    act(() => one.current!.setOwn({ status: "dnd", statusText: null }, Date.now()));
    expect(two.current!.own.status).toBe("away");
    const other = [...channels][0];
    act(() => other.postMessage({ own: { status: "bogus" }, statusAt: Date.now() + 120_000 }));
    expect(two.current!.own.status).toBe("away");
  });
});
