// @vitest-environment jsdom
import { act, render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TurnstileField, type TurnstileHandle } from "./turnstile-field";

const fake = { render: vi.fn(), reset: vi.fn(), remove: vi.fn() };

beforeEach(() => {
  vi.clearAllMocks();
  fake.render.mockReturnValue("widget-1");
  (window as unknown as { turnstile: typeof fake }).turnstile = fake;
});

afterEach(() => {
  delete (window as unknown as { turnstile?: unknown }).turnstile;
  document.head.querySelectorAll("script").forEach((s) => s.remove());
});

function renderedOptions() {
  return fake.render.mock.calls[0][1] as Record<string, unknown> & { callback: (t: string) => void };
}

describe("TurnstileField", () => {
  it("renders nothing without a site key and adds no script", () => {
    const { container } = render(<TurnstileField siteKey={null} action="sign-up" />);
    expect(container).toBeEmptyDOMElement();
    expect(fake.render).not.toHaveBeenCalled();
    expect(document.querySelector("script[src*='challenges.cloudflare.com']")).toBeNull();
  });

  it("renders explicitly with the site key, the action, interaction-only, theme auto and flexible size", () => {
    const { container } = render(<TurnstileField siteKey="site-key" action="sign-up" />);
    expect(fake.render).toHaveBeenCalledWith(container.firstChild, expect.objectContaining({
      sitekey: "site-key",
      action: "sign-up",
      appearance: "interaction-only",
      theme: "auto",
      size: "flexible",
    }));
    const opts = renderedOptions();
    expect(typeof opts.callback).toBe("function");
    expect(typeof opts["expired-callback"]).toBe("function");
    expect(typeof opts["error-callback"]).toBe("function");
  });

  it("loads the explicit-render script when the API is not on the page yet", () => {
    delete (window as unknown as { turnstile?: unknown }).turnstile;
    render(<TurnstileField siteKey="site-key" action="sign-up" />);
    const script = document.querySelector<HTMLScriptElement>("script[src*='challenges.cloudflare.com']");
    expect(script?.src).toBe("https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit");
    expect(fake.render).not.toHaveBeenCalled();
    (window as unknown as { turnstile: typeof fake }).turnstile = fake;
    act(() => {
      script?.dispatchEvent(new Event("load"));
    });
    expect(fake.render).toHaveBeenCalledTimes(1);
  });

  it("hands the token to a waiting submit", async () => {
    const ref = createRef<TurnstileHandle>();
    render(<TurnstileField ref={ref} siteKey="site-key" action="sign-up" />);
    const waiting = ref.current!.token(5000);
    act(() => renderedOptions().callback("token-abc"));
    await expect(waiting).resolves.toBe("token-abc");
    await expect(ref.current!.token(5000)).resolves.toBe("token-abc");
  });

  it("resolves null when no token arrives within the wait", async () => {
    vi.useFakeTimers();
    try {
      const ref = createRef<TurnstileHandle>();
      render(<TurnstileField ref={ref} siteKey="site-key" action="sign-up" />);
      const waiting = ref.current!.token(5000);
      await act(async () => {
        vi.advanceTimersByTime(5000);
      });
      await expect(waiting).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears an expired token, and reset() drops it and resets the widget", async () => {
    const ref = createRef<TurnstileHandle>();
    render(<TurnstileField ref={ref} siteKey="site-key" action="sign-up" />);
    act(() => renderedOptions().callback("token-abc"));
    act(() => (renderedOptions()["expired-callback"] as () => void)());
    const waiting = ref.current!.token(20);
    await expect(waiting).resolves.toBeNull();

    act(() => renderedOptions().callback("token-2"));
    await expect(ref.current!.token(20)).resolves.toBe("token-2");
    act(() => ref.current!.reset());
    expect(fake.reset).toHaveBeenCalledWith("widget-1");
    await expect(ref.current!.token(20)).resolves.toBeNull();
  });

  it("removes the widget on unmount", () => {
    const { unmount } = render(<TurnstileField siteKey="site-key" action="sign-up" />);
    unmount();
    expect(fake.remove).toHaveBeenCalledWith("widget-1");
  });
});
