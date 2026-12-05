// Cloudflare Turnstile under the last field of a form (0.8.4 spec 5). Explicit render, so the widget is placed
// where the form wants it. `siteKey` comes from the page (the server reads TURNSTILE_SITE_KEY); with no key this
// renders nothing and the form sends no header. The parent reads the token through the ref.
// Client API (Cloudflare docs): turnstile.render(el, opts) -> widget id, reset(id), remove(id).

"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render(el: HTMLElement, options: Record<string, unknown>): string;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
};

/** What the parent form uses: wait for a token before submitting, and reset the widget after a refusal. */
export type TurnstileHandle = {
  token(timeoutMs: number): Promise<string | null>;
  reset(): void;
};

type State = { token: string | null; widget: string | null; waiters: Array<(token: string) => void> };

function turnstile(): TurnstileApi | undefined {
  return (window as unknown as { turnstile?: TurnstileApi }).turnstile;
}

function deliver(state: State, token: string | null) {
  state.token = token;
  if (token) {
    const waiting = state.waiters;
    state.waiters = [];
    waiting.forEach((resolve) => resolve(token));
  }
}

/** Runs `run` once the Turnstile script is available. The script is added once per page. */
function whenReady(run: () => void) {
  if (turnstile()) return run();
  let script = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
  if (!script) {
    script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    document.head.appendChild(script);
  }
  script.addEventListener("load", run, { once: true });
}

export const TurnstileField = forwardRef<TurnstileHandle, { siteKey: string | null; action: string }>(function TurnstileField(
  { siteKey, action },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef<State>({ token: null, widget: null, waiters: [] });

  useImperativeHandle(
    ref,
    () => ({
      token(timeoutMs: number) {
        const current = state.current;
        if (current.token) return Promise.resolve(current.token);
        if (!siteKey) return Promise.resolve(null);
        return new Promise<string | null>((resolve) => {
          const timer = setTimeout(() => {
            current.waiters = current.waiters.filter((w) => w !== waiter);
            resolve(null);
          }, timeoutMs);
          const waiter = (token: string) => {
            clearTimeout(timer);
            resolve(token);
          };
          current.waiters.push(waiter);
        });
      },
      reset() {
        const current = state.current;
        deliver(current, null);
        if (current.widget && turnstile()) turnstile()?.reset(current.widget);
      },
    }),
    [siteKey],
  );

  useEffect(() => {
    if (!siteKey || !host.current) return;
    const el = host.current;
    const current = state.current;
    let cancelled = false;

    whenReady(() => {
      const api = turnstile();
      if (cancelled || !api) return;
      current.widget = api.render(el, {
        sitekey: siteKey,
        action,
        appearance: "interaction-only",
        theme: "auto",
        size: "flexible",
        callback: (token: string) => deliver(current, token),
        "expired-callback": () => deliver(current, null),
        "error-callback": () => deliver(current, null),
        "timeout-callback": () => deliver(current, null),
      });
    });

    return () => {
      cancelled = true;
      if (current.widget && turnstile()) turnstile()?.remove(current.widget);
      current.widget = null;
      deliver(current, null);
    };
  }, [siteKey, action]);

  if (!siteKey) return null;
  return <div ref={host} />;
});
