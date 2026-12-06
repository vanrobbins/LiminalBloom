import { describe, expect, it } from "vitest";

import { callAi } from "./call";

// A bad shape is a programming error and throws before anything is read or sent (0.8.8 spec "Prompt safety").
describe("callAi request shape", () => {
  const person = { userId: "u", name: "Jo" };
  it("refuses a conversation that does not start with the user", async () => {
    await expect(callAi("S", person, { purpose: "auto_build", messages: [{ role: "assistant", content: "Sure:" }], maxTokens: 10 })).rejects.toThrow();
    await expect(callAi("S", person, { purpose: "auto_build", messages: [{ role: "assistant", content: "Sure:" }, { role: "user", content: "Hi" }], maxTokens: 10 })).rejects.toThrow();
  });
});
