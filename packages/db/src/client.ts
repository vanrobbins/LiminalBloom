// The one recipe for a database connection, shared by every app. It takes the connection string as an
// argument and reads no environment, so each app decides which string it uses (see db/index.ts).

import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";

export function createDb<TSchema extends Record<string, unknown>>(url: string, schema: TSchema) {
  return drizzle(neon(url), { schema });
}

export type Db = ReturnType<typeof createDb>;
