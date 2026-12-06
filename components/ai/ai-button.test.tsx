import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AiStatus } from "@/lib/ai/status";

import { AiButton } from "./ai-button";

const status = (over: Partial<AiStatus>): AiStatus => ({ state: "ready", canConnect: false, usedToday: 0, dailyCap: null, model: "claude-sonnet-5-5", ...over });

describe("AiButton", () => {
  it("ready: an enabled button that calls onClick, with no line when there is no limit", async () => {
    const onClick = vi.fn();
    render(<AiButton status={status({})} onClick={onClick}>Build with AI</AiButton>);
    const button = screen.getByRole("button", { name: "Build with AI" });
    expect(button).not.toHaveAttribute("aria-disabled");
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/left today/)).toBeNull();
  });

  it("ready with a limit: says how many are left today", () => {
    render(<AiButton status={status({ dailyCap: 20, usedToday: 5 })}>Build with AI</AiButton>);
    expect(screen.getByText("15 of 20 left today")).toBeInTheDocument();
  });

  it("off: disabled in words, no link, even for someone who can connect", () => {
    render(<AiButton status={status({ state: "off", canConnect: true })}>Build with AI</AiButton>);
    expect(screen.getByRole("button", { name: "Build with AI" })).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("AI is turned off for the app right now.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("not connected: a link to the Store page only with canConnect, else plain words", () => {
    const { unmount } = render(<AiButton status={status({ state: "not_connected", canConnect: true })}>Build with AI</AiButton>);
    expect(screen.getByRole("link", { name: "Connect AI on the Store page." })).toHaveAttribute("href", "/store#ai");
    unmount();
    render(<AiButton status={status({ state: "not_connected", canConnect: false })}>Build with AI</AiButton>);
    expect(screen.getByText("AI isn't connected for this store yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("capped: names the limit, no link", () => {
    render(<AiButton status={status({ state: "capped", dailyCap: 20, usedToday: 20 })}>Build with AI</AiButton>);
    expect(screen.getByText("You've used today's 20 AI requests. More tomorrow.")).toBeInTheDocument();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("a disabled one stays focusable and never calls onClick", async () => {
    const onClick = vi.fn();
    const user = userEvent.setup();
    render(<AiButton status={status({ state: "not_connected" })} onClick={onClick}>Build with AI</AiButton>);
    const button = screen.getByRole("button", { name: "Build with AI" });
    expect(button).not.toBeDisabled();
    await user.tab();
    expect(button).toHaveFocus();
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
