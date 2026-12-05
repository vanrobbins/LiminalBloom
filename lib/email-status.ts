// What Account shows on the Email row (0.8.4 spec 4.1 item 5): confirmed or not, and nothing at all when mail is off
// (there is no link to send).

import "server-only";

import { servicesFromEnv } from "@liminal-bloom/services/config";
import { eq } from "drizzle-orm";

import { db } from "@/db";
import { user } from "@/db/auth-schema";

export type EmailStatus = "confirmed" | "unconfirmed" | "off";

export async function emailStatusFor(userId: string): Promise<EmailStatus> {
  if (servicesFromEnv(process.env).mail === "off") return "off";
  const [row] = await db.select({ verified: user.emailVerified }).from(user).where(eq(user.id, userId)).limit(1);
  return row?.verified ? "confirmed" : "unconfirmed";
}
