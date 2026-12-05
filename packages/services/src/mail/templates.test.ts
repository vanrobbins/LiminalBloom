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
      subject: "You were invited to a store on Liminal Bloom",
    });
    expect(companyInvite({ to: "a@b.c", inviter: "Mara", company: "Acme", url: URL }).subject).toBe("You were invited to a company on Liminal Bloom");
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
    const evil = '<script>alert("x")</script> & Co\r\nBcc: x';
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
    expect(mail.subject).toBe("A schedule was shared with you on Liminal Bloom");
    expect(mail.text).toContain(URL);
    expect(mail.html).toContain(esc(URL));
    expect(mail.html).not.toContain("<b>Week</b>");
  });

  it("replaces link-looking or email-looking names with generic words, and no name is in any subject", () => {
    for (const bad of ["Visit evil.example now", "http://evil.test/x", "www.evil", "me@evil.test", "Store (evil.co.uk)"]) {
      const invite = storeInvite({ to: "a@b.c", inviter: bad, store: bad, role: "R", url: URL });
      expect(invite.text).toContain("Someone invited you to a store as R.");
      expect(invite.text).not.toContain("evil");
      expect(invite.html).not.toContain("evil");
      expect(invite.subject).not.toContain("evil");
      expect(companyInvite({ to: "a@b.c", inviter: bad, company: bad, url: URL }).text).toContain("Someone invited you to a company.");
      const share = scheduleShare({ to: "a@b.c", sharer: bad, schedule: bad, role: "can edit", url: URL });
      expect(share.text).toContain("Someone shared the schedule a schedule with you");
      expect(share.text.split("Open it")[0]).not.toContain("evil");
    }
    const plain = storeInvite({ to: "a@b.c", inviter: "Mara Lee", store: "Pioneer Place", role: "R", url: URL });
    expect(plain.text).toContain("Mara Lee invited you to Pioneer Place");
    expect(plain.subject).not.toContain("Mara");
  });
});
