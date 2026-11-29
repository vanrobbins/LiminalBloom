// changePasswordAction with the guard, Better Auth and the cookie hand-off stood in:
// what is checked is what the action asks Better Auth for, and what it answers in words.

import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAccountPerson: vi.fn(),
  changePassword: vi.fn(),
  applyAuthCookies: vi.fn(),
  keepShortSessionShort: vi.fn(),
  tries: 0, // the per-person count of tries, stood in for lib/password-guesses
  claimGuess: vi.fn(),
  clearWrongGuesses: vi.fn(),
  setInAppInvitations: vi.fn(),
  redirect: vi.fn((path: string) => {
    throw new Error(`redirect:${path}`);
  }),
}));

vi.mock("next/headers", () => ({ headers: async () => new Headers({ cookie: "session=1" }) }));
vi.mock("@/lib/auth", () => ({ auth: { api: { changePassword: mocks.changePassword } } }));
vi.mock("@/lib/auth-cookies", () => ({ applyAuthCookies: mocks.applyAuthCookies }));
vi.mock("@/lib/change-password", () => ({ keepShortSessionShort: mocks.keepShortSessionShort }));
vi.mock("@/lib/password-guesses", () => ({
  claimGuess: mocks.claimGuess,
  clearWrongGuesses: mocks.clearWrongGuesses,
}));
vi.mock("@/lib/invitations/settings", () => ({ setInAppInvitations: mocks.setInAppInvitations }));
vi.mock("@/lib/current-member", () => ({ requireAccountPerson: mocks.requireAccountPerson }));

import { changePasswordAction, setInAppInvitationsAction } from "./actions";

const OLD = "old-password-1";
const NEW = "new-password-2";
const answer = { headers: new Headers({ "set-cookie": "x=1" }), response: { token: "t" } };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.tries = 0;
  mocks.claimGuess.mockImplementation(async () => (mocks.tries += 1) <= 5);
  mocks.requireAccountPerson.mockResolvedValue({ kind: "member", user: { id: "u1" } });
  mocks.changePassword.mockResolvedValue(answer);
});

describe("changePasswordAction", () => {
  it("asks Better Auth to change it and always to revoke the other sessions, with the request's headers, then hands over the new cookie", async () => {
    expect(await changePasswordAction(OLD, NEW, NEW)).toEqual({ status: "saved", message: "Password changed. Your other sessions were signed out." });
    expect(mocks.changePassword).toHaveBeenCalledTimes(1);
    const call = mocks.changePassword.mock.calls[0][0];
    expect(call.body).toEqual({ currentPassword: OLD, newPassword: NEW, revokeOtherSessions: true });
    expect(call.headers.get("cookie")).toBe("session=1");
    expect(call.returnHeaders).toBe(true);
    expect(mocks.applyAuthCookies).toHaveBeenCalledWith(answer.headers);
  });

  it("sends a signed-out visitor to sign in and changes nothing", async () => {
    mocks.requireAccountPerson.mockImplementation(async () => mocks.redirect("/sign-in"));
    await expect(changePasswordAction(OLD, NEW, NEW)).rejects.toThrow("redirect:/sign-in");
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it("lets a person whose stores are all paused change their password", async () => {
    mocks.requireAccountPerson.mockResolvedValue({ kind: "paused", user: { id: "u1" }, stores: [] });
    const answer = { headers: new Headers(), response: { token: null } };
    mocks.changePassword.mockResolvedValue(answer);
    await expect(changePasswordAction(OLD, NEW, NEW)).resolves.toMatchObject({ status: "saved" });
    expect(mocks.changePassword).toHaveBeenCalled();
  });

  it("checks the person before it reads or changes anything", async () => {
    mocks.requireAccountPerson.mockRejectedValue(new Error("stop"));
    await expect(changePasswordAction(OLD, NEW, NEW)).rejects.toThrow("stop");
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it.each([
    [["", NEW, NEW], "current", "Enter your current password."],
    [[OLD, "short", "short"], "new", "Use at least 8 characters."],
    [[OLD, "x".repeat(129), "x".repeat(129)], "new", "Use at most 128 characters."],
    [[OLD, NEW, "different-password"], "confirm", "The two new passwords don't match."],
    [[OLD, OLD, OLD], "new", "Choose a password different from your current one."],
    [[1, NEW, NEW], "current", "Enter your current password."],
    [[OLD, null, null], "new", "Use at least 8 characters."],
  ] as const)("refuses %j in words without calling Better Auth", async (args, field, message) => {
    expect(await changePasswordAction(...(args as [unknown, unknown, unknown]))).toEqual({ status: "refused", field, message });
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it("a wrong current password is said next to that field, and no cookie is touched", async () => {
    mocks.changePassword.mockRejectedValue(new APIError("BAD_REQUEST", { message: "Invalid password", code: "INVALID_PASSWORD" }));
    expect(await changePasswordAction(OLD, NEW, NEW)).toEqual({ status: "refused", field: "current", message: "That isn't your current password." });
    expect(mocks.applyAuthCookies).not.toHaveBeenCalled();
  });

  it("any other failure is a plain 'try again', never Better Auth's message", async () => {
    mocks.changePassword.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.1:5432"));
    expect(await changePasswordAction(OLD, NEW, NEW)).toEqual({ status: "refused", message: "Couldn't change the password. Try again." });
    mocks.changePassword.mockRejectedValue(new APIError("INTERNAL_SERVER_ERROR", { message: "secret detail" }));
    expect(await changePasswordAction(OLD, NEW, NEW)).toEqual({ status: "refused", message: "Couldn't change the password. Try again." });
  });

  it("counts each try against the person before Better Auth is asked, and clears the count on success, after cutting a short session short", async () => {
    mocks.changePassword.mockRejectedValueOnce(new APIError("BAD_REQUEST", { message: "Invalid password", code: "INVALID_PASSWORD" }));
    await changePasswordAction(OLD, NEW, NEW);
    expect(mocks.claimGuess).toHaveBeenCalledWith("u1");
    expect(mocks.clearWrongGuesses).not.toHaveBeenCalled();
    await changePasswordAction(OLD, NEW, NEW);
    expect(mocks.clearWrongGuesses).toHaveBeenCalledWith("u1");
    expect(mocks.keepShortSessionShort).toHaveBeenCalledWith("t", expect.any(Headers));
  });

  it("a refused input is not a try: nothing is counted before it", async () => {
    await changePasswordAction("", NEW, NEW);
    expect(mocks.claimGuess).not.toHaveBeenCalled();
  });

  it("refuses the 6th try after 5 wrong ones without calling Better Auth, even with the right password", async () => {
    mocks.changePassword.mockRejectedValue(new APIError("BAD_REQUEST", { message: "Invalid password", code: "INVALID_PASSWORD" }));
    for (let i = 0; i < 5; i++) expect(await changePasswordAction("wrong-guess-" + i, NEW, NEW)).toMatchObject({ field: "current" });
    expect(mocks.changePassword).toHaveBeenCalledTimes(5);
    mocks.changePassword.mockResolvedValue(answer);
    expect(await changePasswordAction(OLD, NEW, NEW)).toEqual({ status: "refused", message: "Too many tries. Try again in a few minutes." });
    expect(mocks.changePassword).toHaveBeenCalledTimes(5);
    expect(mocks.applyAuthCookies).not.toHaveBeenCalled();
  });
});

describe("setInAppInvitationsAction", () => {
  it("saves the switch for the session's own person", async () => {
    expect(await setInAppInvitationsAction(false)).toEqual({ status: "saved" });
    expect(mocks.setInAppInvitations).toHaveBeenCalledWith("u1", false);
  });

  it.each([["yes"], [undefined], [1]])("refuses %s and saves nothing", async (input) => {
    expect(await setInAppInvitationsAction(input)).toEqual({ status: "invalid" });
    expect(mocks.setInAppInvitations).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to sign in and saves nothing", async () => {
    mocks.requireAccountPerson.mockImplementation(async () => mocks.redirect("/sign-in"));
    await expect(setInAppInvitationsAction(true)).rejects.toThrow("redirect:/sign-in");
    expect(mocks.setInAppInvitations).not.toHaveBeenCalled();
  });
});
