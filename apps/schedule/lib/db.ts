// The schedule app's database connection, built on first use. Import `getDb` from here on the server only.
// Lazy so that `next build` with no environment (Vercel's build) never reads DATABASE_URL at import time.

import { createDb } from "@liminal-bloom/db";
import * as authSchema from "@liminal-bloom/db/auth-schema";
import { cleanEnv } from "@liminal-bloom/services/config";

// A blank DATABASE_URL_POOLED (as in .env.example) counts as unset, like the root app.
let db: ReturnType<typeof createDb<typeof authSchema>> | undefined;

export function getDb() {
  if (db) return db;
  const url = cleanEnv(process.env.DATABASE_URL_POOLED ?? "") || cleanEnv(process.env.DATABASE_URL ?? "");
  if (url === "") throw new Error("DATABASE_URL is not set. Check .env.local locally, or the project's environment variables in Vercel.");
  db = createDb(url, authSchema);
  return db;
}
