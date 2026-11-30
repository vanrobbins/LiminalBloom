// "Last seen" without a heartbeat (spec 0.7.2b 2.3): the token route calls this on every issue and one
// statement moves the time forward only when it is empty or over 5 minutes old. account_settings has no
// grant for the store role, so this runs as the table owner with the user id given by hand (DECISIONS 11-12).

import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

export async function touchLastSeen(userId: string): Promise<void> {
  await db.execute(sql`
    insert into account_settings (user_id, last_seen_at) values (${userId}, now())
    on conflict (user_id) do update set last_seen_at = now()
    where account_settings.last_seen_at is null or account_settings.last_seen_at < now() - interval '5 minutes'
  `);
}
