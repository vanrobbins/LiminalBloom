import "server-only";

import type { ServicesConfig } from "../config";
import { makeMemoryLimiter } from "./memory";
import type { Limiter } from "./types";
import { makeUpstashLimiter } from "./upstash";

export { betterAuthStorage } from "./better-auth-storage";
export { appRules, authRules, autoBuildRule, signInFailRules, TOTP_USED_SECONDS } from "./rules";
export type { BetterAuthStorage, LimitResult, Limiter, Rule } from "./types";

/** Upstash when its keys are set, else per-instance memory. Reads no env: `config` comes from `servicesFromEnv`. */
export function makeLimiter(config: Pick<ServicesConfig, "limits" | "upstash">): Limiter {
  return config.limits === "upstash" && config.upstash ? makeUpstashLimiter(config.upstash) : makeMemoryLimiter();
}
