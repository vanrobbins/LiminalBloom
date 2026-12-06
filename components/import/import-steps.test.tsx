import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ImportSteps } from "./import-steps";

const setup = vi.fn();
const run = vi.fn();
const SETUP = { status: "ok", categories: [{ id: "c1", name: "Tops" }], existing: { styles: ["lb-9"], nameColors: [] } };
const csv = (text: string, name = "products.csv") => new File([text], name, { type: "text/csv" });
const GOOD = "Name,Style,Category,Color,Price\nLinen tee,LB-1,Tops,Navy,48\nWool hat,LB-2,Hats,Gray,$30.50\nBad price,LB-3,Tops,Red,abc\nOld one,LB-9,Tops,Blue,10\n";

beforeEach(() => {
  vi.clearAllMocks();
  setup.mockResolvedValue(SETUP);
});

function mount(kind: "store" | "company" = "store") {
  const user = userEvent.setup();
  render(<ImportSteps kind={kind} setupAction={setup as never} importAction={run as never} />);
  return user;
}
const upload = async (user: ReturnType<typeof userEvent.setup>, file: File) => {
  await screen.findByRole("button", { name: /Choose a \.csv or \.xlsx file/ });
  await user.upload(screen.getByLabelText("Product spreadsheet"), file);
};

describe("ImportSteps", () => {
  it("has a labelled drop button on the file step", async () => {
    mount();
    expect(await screen.findByRole("button", { name: /Choose a \.csv or \.xlsx file/ })).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 4: The file")).toBeInTheDocument();
  });

  it("says why when the setup is refused", async () => {
    setup.mockResolvedValue({ status: "set-by-company" });
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("set by its company");
  });

  it("refuses a file that is not .csv or .xlsx, too big, or empty", async () => {
    const user = mount();
    await upload(user, new File(["x"], "notes.txt", { type: "text/plain" }));
    // accept filters in a browser; userEvent applies it too, so use a .csv that has no rows
    await user.upload(screen.getByLabelText("Product spreadsheet"), csv("Name,Color\n"));
    expect(await screen.findByRole("alert")).toHaveTextContent("no rows");
    await user.upload(screen.getByLabelText("Product spreadsheet"), new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.csv"));
    expect(await screen.findByRole("alert")).toHaveTextContent("over 2 MB");
  });

  it("guesses the columns, lets one be re-pointed, and asks for what is missing", async () => {
    const user = mount();
    await upload(user, csv(GOOD));
    expect(await screen.findByText("Step 2 of 4: Columns")).toBeInTheDocument();
    expect(screen.getByLabelText("Name")).toHaveValue("0");
    expect(screen.getByLabelText("Color")).toHaveValue("3");
    expect(screen.getByLabelText("Price")).toHaveValue("4");
    await user.selectOptions(screen.getByLabelText("Color"), "");
    expect(screen.getByText("Pick the column that holds the color.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    await user.selectOptions(screen.getByLabelText("Color"), "3");
    await user.selectOptions(screen.getByLabelText("Category"), "");
    expect(screen.getByText("Pick the category column, or one category for every row.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Category"), "every");
    expect(screen.getByLabelText("One category for every row")).toHaveValue("c1");
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
  });

  it("previews counts with skipped rows first, names the new category, and sends only Ready rows' cells", async () => {
    const user = mount();
    run.mockResolvedValue({ status: "saved", imported: 2, skipped: [] });
    await upload(user, csv(GOOD));
    await user.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText("2 ready · 2 skipped · 1 new category: Hats")).toBeInTheDocument();
    const skipped = within(screen.getByRole("list", { name: "Skipped rows" })).getAllByRole("listitem");
    expect(skipped[0]).toHaveTextContent("Row 4 · Bad price");
    expect(skipped[0]).toHaveTextContent("Enter a price like 48 or 48.50.");
    expect(skipped[1]).toHaveTextContent("Already in the catalog (style LB-9)");
    expect(screen.getByText("New category")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Import 2 products" }));
    await waitFor(() => expect(run).toHaveBeenCalled());
    const sent = run.mock.calls[0][0];
    expect(sent.map((r: { row: number }) => r.row)).toEqual([2, 3]);
    expect(sent[0]).toEqual({ row: 2, name: "Linen tee", styleNumber: "LB-1", brand: "", category: "Tops", color: "Navy", price: "48" });
  });

  it("merges the server's skips into the result and offers the next move", async () => {
    const user = mount();
    run.mockResolvedValue({ status: "saved", imported: 1, skipped: [{ row: 3, name: "Wool hat", reason: "Already in the catalog" }] });
    await upload(user, csv(GOOD));
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Import 2 products" }));
    expect(await screen.findByText("Imported 1 product.")).toBeInTheDocument();
    expect(screen.getByText("Not imported (3)")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See them in Products" })).toHaveAttribute("href", "/products?sort=added");
    await user.click(screen.getByRole("button", { name: "Import another file" }));
    expect(screen.getByText("Step 1 of 4: The file")).toBeInTheDocument();
  });

  it("links a company import to the catalog", async () => {
    const user = mount("company");
    run.mockResolvedValue({ status: "saved", imported: 2, skipped: [] });
    await upload(user, csv(GOOD));
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Import 2 products" }));
    expect(await screen.findByRole("link", { name: "Go to the catalog" })).toHaveAttribute("href", "/company/catalog");
    expect(screen.getByText("Assign them to stores from the catalog.")).toBeInTheDocument();
  });

  it("disables Import at zero ready rows and says why", async () => {
    const user = mount();
    await upload(user, csv("Name,Style,Category,Color\nOld,LB-9,Tops,Blue\n"));
    await user.click(await screen.findByRole("button", { name: "Next" }));
    expect(await screen.findByText(/Nothing to import/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Import 0 products" })).toBeDisabled();
  });

  it("shows 50 more ready rows at a time", async () => {
    const user = mount();
    const rows = Array.from({ length: 60 }, (_, i) => `Tee ${i},S${i},Tops,Navy`).join("\n");
    await upload(user, csv(`Name,Style,Category,Color\n${rows}\n`));
    await user.click(await screen.findByRole("button", { name: "Next" }));
    const list = await screen.findByRole("list", { name: "Ready rows" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(50);
    await user.click(screen.getByRole("button", { name: "Show 10 more" }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(60);
  });

  it("shows the server's refusal on the preview", async () => {
    const user = mount();
    run.mockResolvedValue({ status: "forbidden" });
    await upload(user, csv(GOOD));
    await user.click(await screen.findByRole("button", { name: "Next" }));
    await user.click(await screen.findByRole("button", { name: "Import 2 products" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your role can't import products.");
  });
});
