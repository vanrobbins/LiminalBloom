import { describe, expect, it } from "vitest";

import { headerAmounts, sendInput, wantsOf, type SendAmounts } from "./send-input";

const A = "11111111-1111-4111-8111-111111111111";
const S = "22222222-2222-4222-8222-222222222222";

describe("send input", () => {
  it("turns every shape of amounts into wants, leaving zeros out", () => {
    expect(wantsOf({ mode: "same", each: 4 })).toEqual([{ gkey: "all", sizeId: null, qty: 4 }]);
    expect(wantsOf({ mode: "same", sizes: { [S]: 2, [A]: 0 } })).toEqual([{ gkey: "all", sizeId: S, qty: 2 }]);
    expect(wantsOf({ mode: "volume", groups: { [A]: 12, none: 0 } })).toEqual([{ gkey: A, sizeId: null, qty: 12 }]);
    expect(wantsOf({ mode: "volume", groupSizes: { none: { [S]: 3 } } })).toEqual([{ gkey: "none", sizeId: S, qty: 3 }]);
  });

  it("keeps one plain number as quantity_per_store and everything else as by_volume", () => {
    expect(headerAmounts({ mode: "same", each: 4 })).toEqual({ quantityPerStore: 4, byVolume: null });
    expect(headerAmounts({ mode: "same", sizes: { [S]: 2, [A]: 0 } })).toEqual({ quantityPerStore: null, byVolume: { all: { [S]: 2 } } });
    expect(headerAmounts({ mode: "volume", groups: { [A]: 12, none: 0 } })).toEqual({ quantityPerStore: null, byVolume: { [A]: 12, none: 0 } });
  });

  it("refuses numbers outside 1-9999 (0 only inside by volume), a bad group key and an unknown target", () => {
    const ok = { productId: A, target: { kind: "all" }, requestId: S };
    const amounts = (a: SendAmounts | object) => sendInput.safeParse({ ...ok, amounts: a }).success;
    expect(amounts({ mode: "same", each: 0 })).toBe(false);
    expect(amounts({ mode: "same", each: 10000 })).toBe(false);
    expect(amounts({ mode: "volume", groups: { [A]: 0 } })).toBe(true);
    expect(amounts({ mode: "volume", groups: { nope: 1 } })).toBe(false);
    expect(sendInput.safeParse({ ...ok, target: { kind: "everywhere" }, amounts: { mode: "same", each: 1 } }).success).toBe(false);
  });
});
