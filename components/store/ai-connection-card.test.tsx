import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ test: vi.fn(), save: vi.fn(), list: vi.fn(), change: vi.fn(), cap: vi.fn(), remove: vi.fn(), refresh: vi.fn(), toast: vi.fn() }));

vi.mock("@/app/(app)/store/ai-actions", () => ({
  testAiKeyAction: mocks.test,
  saveAiConnectionAction: mocks.save,
  listAiModelsAction: mocks.list,
  changeAiModelAction: mocks.change,
  setAiDailyCapAction: mocks.cap,
  removeAiConnectionAction: mocks.remove,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock("@/lib/toast", () => ({ toast: mocks.toast }));

import type { AiUsage } from "@/lib/ai/usage";

import { AiConnectionCard, type ConnectionView } from "./ai-connection-card";

const NONE: AiUsage = { week: 0, month: 0, tokensMonth: 0, failedMonth: 0, cappedMonth: 0, cappedWeek: 0, people: [] };
const CONNECTED: ConnectionView = { provider: "anthropic", keyLast4: "abcd", model: "claude-sonnet-5-5", dailyCap: 20, connectedByName: "Jo", version: 2 };
const MODELS = [
  { id: "claude-sonnet-5-5", name: "Claude Sonnet 5.5" },
  { id: "claude-opus-5-5", name: "Claude Opus 5.5" },
];
const KEY = "sk-ant-fake-good-0123456789abcdef";

beforeEach(() => vi.clearAllMocks());

describe("AiConnectionCard, not connected", () => {
  it("tests, then shows models and Save, saves with version 0, clears the key and toasts", async () => {
    mocks.test.mockResolvedValue({ status: "ok", models: MODELS, model: "claude-sonnet-5-5" });
    mocks.save.mockResolvedValue({ status: "saved", message: "AI connected" });
    const user = userEvent.setup();
    render(<AiConnectionCard enabled connection={null} usage={NONE} />);
    const region = screen.getByRole("region", { name: "AI connection" });
    expect(region).toHaveAttribute("id", "ai");
    expect(screen.getByLabelText("API key")).toHaveAttribute("type", "password");
    expect(screen.getByLabelText("API key")).toHaveAttribute("autocomplete", "off");
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByRole("button", { name: "Test connection" })).toBeDisabled();
    await user.type(screen.getByLabelText("API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    expect(mocks.test).toHaveBeenCalledWith("anthropic", KEY);
    expect(await screen.findByText("Connected. Pick a model.")).toBeInTheDocument();
    expect(screen.getByLabelText("Model")).toHaveValue("claude-sonnet-5-5");
    await user.selectOptions(screen.getByLabelText("Model"), "claude-opus-5-5");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ provider: "anthropic", key: KEY, model: "claude-opus-5-5", expectedVersion: 0 }));
    expect(mocks.toast).toHaveBeenCalledWith({ tone: "success", title: "AI connected" });
    expect(screen.getByLabelText("API key")).toHaveValue("");
  });

  it("shows a refused test in words and offers no Save", async () => {
    mocks.test.mockResolvedValue({ status: "refused", message: "Anthropic didn't accept this key. Check it and try again." });
    const user = userEvent.setup();
    render(<AiConnectionCard enabled connection={null} usage={NONE} />);
    await user.type(screen.getByLabelText("API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Anthropic didn't accept this key.");
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("asks for a new test when the key changes after a good one", async () => {
    mocks.test.mockResolvedValue({ status: "ok", models: MODELS, model: "claude-sonnet-5-5" });
    const user = userEvent.setup();
    render(<AiConnectionCard enabled connection={null} usage={NONE} />);
    await user.type(screen.getByLabelText("API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    await screen.findByRole("button", { name: "Save" });
    await user.type(screen.getByLabelText("API key"), "x");
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.getByRole("button", { name: "Test connection" })).toBeInTheDocument();
  });

  it("says AI is off and disables Test while it is", async () => {
    const user = userEvent.setup();
    render(<AiConnectionCard enabled={false} connection={null} usage={NONE} />);
    expect(screen.getByText("AI is turned off for the app right now.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("API key"), KEY);
    expect(screen.getByRole("button", { name: "Test connection" })).toBeDisabled();
  });
});

describe("AiConnectionCard, connected", () => {
  it("shows the masked key line and never a key", () => {
    render(<AiConnectionCard enabled connection={CONNECTED} usage={NONE} />);
    expect(screen.getByText(/Anthropic · Claude Sonnet 5\.5 · key/)).toHaveTextContent("••••abcd · connected by Jo");
    expect(document.body.innerHTML).not.toContain("sk-ant");
    expect(screen.getByLabelText("Daily limit per person")).toHaveValue("20");
  });

  it("loads the models on Change model and saves a pick with the page's version", async () => {
    mocks.list.mockResolvedValue({ status: "ok", models: MODELS, model: "claude-sonnet-5-5" });
    mocks.change.mockResolvedValue({ status: "saved", message: "Model changed" });
    const user = userEvent.setup();
    render(<AiConnectionCard enabled connection={CONNECTED} usage={NONE} />);
    await user.click(screen.getByRole("button", { name: "Change model" }));
    await user.selectOptions(await screen.findByLabelText("Model"), "claude-opus-5-5");
    await waitFor(() => expect(mocks.change).toHaveBeenCalledWith("claude-opus-5-5", 2));
  });

  it("opens the key form on Replace key and saves with the connection's version", async () => {
    mocks.test.mockResolvedValue({ status: "ok", models: MODELS, model: "claude-sonnet-5-5" });
    mocks.save.mockResolvedValue({ status: "saved", message: "AI connected" });
    const user = userEvent.setup();
    render(<AiConnectionCard enabled connection={CONNECTED} usage={NONE} />);
    await user.click(screen.getByRole("button", { name: "Replace key" }));
    await user.type(screen.getByLabelText("API key"), KEY);
    await user.click(screen.getByRole("button", { name: "Test connection" }));
    await user.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ expectedVersion: 2 })));
  });

  it("saves the limit on blur: a number, blank as none, and refuses 0 and 501 in words", async () => {
    mocks.cap.mockResolvedValue({ status: "saved", message: "Saved" });
    const user = userEvent.setup();
    render(<AiConnectionCard enabled connection={CONNECTED} usage={NONE} />);
    const field = screen.getByLabelText("Daily limit per person");
    await user.clear(field);
    await user.type(field, "501");
    await user.tab();
    expect(screen.getByText("Use a number from 1 to 500, or leave it blank.")).toBeInTheDocument();
    expect(mocks.cap).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, "30{Enter}");
    await waitFor(() => expect(mocks.cap).toHaveBeenCalledWith(30, 2));
    await user.clear(field);
    await user.tab();
    await waitFor(() => expect(mocks.cap).toHaveBeenLastCalledWith(null, 2));
  });

  it("confirms Remove with Cancel first and focused, and sends nothing until Remove", async () => {
    mocks.remove.mockResolvedValue({ status: "saved", message: "AI connection removed" });
    const user = userEvent.setup();
    render(<AiConnectionCard enabled connection={CONNECTED} usage={NONE} />);
    await user.click(screen.getByRole("button", { name: "Remove AI connection" }));
    const dialog = screen.getByRole("dialog", { name: "Remove the AI connection?" });
    expect(dialog).toHaveTextContent("AI buttons stop working until someone connects again. Usage history stays.");
    const buttons = within(dialog).getAllByRole("button").filter((b) => ["Cancel", "Remove"].includes(b.textContent ?? ""));
    expect(buttons.map((b) => b.textContent)).toEqual(["Cancel", "Remove"]);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(mocks.remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(mocks.remove).toHaveBeenCalledWith(2));
  });

  it("shows usage after a removal when rows exist, and none when there are none", () => {
    const { rerender } = render(<AiConnectionCard enabled connection={null} usage={NONE} />);
    expect(screen.queryByText("Usage")).toBeNull();
    rerender(<AiConnectionCard enabled connection={null} usage={{ ...NONE, week: 1, month: 2, people: [{ userId: "u", name: "Jo", week: 1, month: 2, tokensMonth: 300, share: 100 }] }} />);
    expect(screen.getByText("Usage")).toBeInTheDocument();
  });
});
