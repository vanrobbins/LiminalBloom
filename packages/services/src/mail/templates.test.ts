import { describe, expect, it } from "vitest";

import { companyInvite, esc, resetPassword, scheduleShare, signInCode, storeInvite, verifyEmail } from "./templates";

const URL = "https://liminalbloom.app/api/auth/verify-email?token=a&callbackURL=/x";

describe("templates", () => {
  it("subjects and kinds", () => {
    expect(verifyEmail({ to: "a@b.c", url: URL })).toMatchObject({ kind: "verify", subject: "Confirm your email for Liminal Bloom" });
    expect(resetPassword({ to: "a@b.c", url: URL })).toMatchObject({ kind: "reset", subject: "Reset your Liminal Bloom password" });
    expect(signInCode({ to: "a@b.c", code: "123456" })).toMatchObject({ kind: "sign-in-code", subject: "Your Liminal Bloom sign-in code" });
    expect(storeInvite({ to: "a@b.c", inviter: "Mara", store: "Pioneer Place", role: "VM Worker", url: URL })).toMatchObject({
      kind: "invite-store",
      subject: "Mara invited you to Pioneer Place",
    });
    expect(companyInvite({ to: "a@b.c", inviter: "Mara", company: "Acme", url: URL }).subject).toBe("Mara invited you to Acme");
  });

  it("puts the link in text and html, and the code in both", () => {
    for (const mail of [verifyEmail({ to: "a@b.c", url: URL }), resetPassword({ to: "a@b.c", url: URL })]) {
      expect(mail.text).toContain(URL);
      expect(mail.html).toContain(esc(URL));
      expect(mail.url).toBe(URL);
    }
    const code = signInCode({ to: "a@b.c", code: "123456" });
    expect(code.text).toContain("123456");
    expect(code.html).toContain("123456");
  });

  it("escapes names in HTML and keeps line breaks out of subjects", () => {
    const evil = '<script>alert("x")</script> & Co\r\nBcc: x@y.z';
    const mail = storeInvite({ to: "a@b.c", inviter: evil, store: "<b>S</b>", role: "R", url: URL });
    expect(mail.html).not.toContain("<script>");
    expect(mail.html).not.toContain("<b>S</b>");
    expect(mail.html).toContain("&lt;script&gt;");
    expect(mail.subject).not.toMatch(/[\r\n]/);
    const company = companyInvite({ to: "a@b.c", inviter: "M", company: "<i>C</i>", url: URL });
    expect(company.html).not.toContain("<i>C</i>");
  });

  it("schedule share: subject, link in both bodies, names escaped", () => {
    const mail = scheduleShare({ to: "a@b.c", sharer: "Mara", schedule: "<b>Week</b>\r\nBcc: x", role: "can edit", url: URL });
    expect(mail).toMatchObject({ kind: "share-schedule", url: URL });
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.subject).toContain("Mara shared");
    expect(mail.text).toContain(URL);
    expect(mail.html).toContain(esc(URL));
    expect(mail.html).not.toContain("<b>Week</b>");
  });
});
