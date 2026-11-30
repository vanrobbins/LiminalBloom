import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ set: vi.fn() }));
vi.mock("@/app/(app)/account/status-actions", () => ({ setStatusAction: mocks.set }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("@/app/(app)/switch-store-actions", () => ({ switchStore: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={href} {...props}>{children}</a> }));
vi.mock("@/lib/toast", () => ({ toast: vi.fn() }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "dark", setTheme: vi.fn() }) }));

import { OwnStatusProvider } from "@/components/presence/own-status";

import { UserMenu } from "./user-menu";

const PROPS = { user: { name: "Van", email: "van@example.com" }, stores: [{ id: "a", name: "Pioneer Place" }], activeStoreId: "a" };
const withStatus = (ui: React.ReactElement, own: { status: "online" | "away" | "dnd"; statusText: string | null } = { status: "online", statusText: null }) => <OwnStatusProvider initial={own}>{ui}</OwnStatusProvider>;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.set.mockResolvedValue({ status: "saved", statusAt: 1000 });
});

describe("UserMenu own status", () => {
  it("has no status row outside the shell's status provider", async () => {
    const user = userEvent.setup();
    render(<UserMenu {...PROPS} variant="sheet" />);
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await screen.findByRole("dialog", { name: "Van" });
    expect(screen.queryByRole("group", { name: "Status" })).toBeNull();
  });

  it("puts the picker under the name in the phone sheet, and a choice saves at once", async () => {
    const user = userEvent.setup();
    render(withStatus(<UserMenu {...PROPS} variant="sheet" />));
    await user.click(screen.getByRole("button", { name: "Account menu" }));
    await screen.findByRole("dialog", { name: "Van" });
    await user.click(screen.getByRole("button", { name: "Away" }));
    expect(mocks.set).toHaveBeenCalledWith({ status: "away", statusText: null });
  });

  it("offers the choices in the dropdown's Status submenu and saves one", async () => {
    const user = userEvent.setup();
    render(withStatus(<UserMenu {...PROPS} variant="sidebar" />, { status: "online", statusText: "Hi" }));
    await user.click(screen.getByRole("button", { name: /Van/ }));
    await user.click(await screen.findByRole("menuitem", { name: "Status: Online" }));
    // By keyboard: jsdom has no pointer geometry for the submenu's pointer-grace area.
    (await screen.findByRole("menuitemradio", { name: "Do not disturb" })).focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(mocks.set).toHaveBeenCalledWith({ status: "dnd", statusText: "Hi" }));
    await waitFor(() => expect(screen.getByRole("menuitemradio", { name: "Do not disturb" })).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByRole("menuitem", { name: "Note: Hi" })).toHaveAttribute("href", "/account#status");
  });
});
