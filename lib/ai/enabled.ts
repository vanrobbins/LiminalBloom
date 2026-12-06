// AI is off app-wide until `AI_ENABLED=1` (0.8.7 spec §1.2). Also the platform's kill switch.

import { optionalEnv } from "@/lib/env";

export function aiEnabled(): boolean {
  return optionalEnv("AI_ENABLED") === "1";
}
