import { describe, expect, it } from "vitest";

import { buildPeers } from "../src/peers";

const ada = { userId: "u1", name: "Ada", initials: "A" };
const bob = { userId: "u2", name: "Bob", initials: "B" };

describe("buildPeers", () => {
  it("lists every clientID a socket set, with that socket's identity", () => {
    expect(buildPeers([{ identity: ada, clientIds: [1, 2] }, { identity: bob, clientIds: [3] }])).toEqual([
      { clientId: 1, ...ada },
      { clientId: 2, ...ada },
      { clientId: 3, ...bob },
    ]);
  });

  it("gives a clientID two sockets claim to the first one", () => {
    expect(buildPeers([{ identity: ada, clientIds: [1] }, { identity: bob, clientIds: [1, 4] }])).toEqual([
      { clientId: 1, ...ada },
      { clientId: 4, ...bob },
    ]);
  });

  it("skips sockets without an identity or clientIDs", () => {
    expect(buildPeers([null, undefined, { clientIds: [9] }, { identity: ada }])).toEqual([]);
  });
});
