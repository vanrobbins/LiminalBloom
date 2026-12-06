// What the mailers speak (0.8.4 spec section 3.1 and 6).

export type MailKind = "verify" | "reset" | "invite-store" | "invite-company" | "sign-in-code" | "share-schedule" | "account-deleted";

export type Mail = {
  to: string;
  subject: string;
  text: string;
  html: string;
  kind: MailKind;
  /** The link in the mail, when it has one (the outbox keeps it so e2e can follow it). */
  url?: string;
};

/**
 * `limited`: this address (or inviter) is over its cap. `busy`: the whole-app cap or Resend's quota.
 * `failed`: anything else. `off`: mail is not configured.
 */
export type MailRefusal = "limited" | "busy" | "failed" | "off";

export type SendResult = { sent: true } | { sent: false; reason: MailRefusal };

/** One way of delivering a mail. Never throws. */
export type Transport = { send(mail: Mail): Promise<SendResult> };

export type Mailer = { mode: "resend" | "outbox" | "off"; send(mail: Mail): Promise<SendResult> };
