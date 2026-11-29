// The store map at phone, tablet and desktop, light and dark (spec §11).
// Every test starts from a known layout in the home store.

import { randomUUID } from "node:crypto";

import type { Page } from "@playwright/test";

import { expect, sizeOf, switchStore, test } from "./fixtures";
import { layoutCounts, resetLayout, seedLayout, sql, storeId } from "./map-store";
import { HOME_STORE, SECOND_STORE } from "./test-account";

const map = (page: Page) => page.getByRole("img", { name: /^Store layout:/ });
const fixtureShape = (page: Page, name: string) => page.locator(`[data-fixture-name="${name}"]`);

async function centreOf(page: Page, selector: string) {
	const box = (await page.locator(selector).first().boundingBox())!;
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 12 });
	await page.mouse.up();
}

async function saved(page: Page) {
	await expect(page.getByRole("status").filter({ hasText: /^Saved$/, visible: true })).toBeVisible({ timeout: 10_000 });
}

/** The editor's client code is running: React attaches its props to the map once it hydrates. */
async function hydrated(page: Page) {
	await page.waitForFunction(() => {
		const svg = document.querySelector("svg[role=img]");
		return svg !== null && Object.keys(svg).some((key) => key.startsWith("__reactProps"));
	});
}

/** On a phone the properties panel rests over the lower map and the bottom bar: close it to reach them. */
async function closePeek(page: Page) {
	if (sizeOf(test.info()) !== "phone") return;
	const panel = page.getByRole("region", { name: "Selected" });
	if (await panel.isVisible()) await panel.getByRole("button", { name: "Close" }).click();
	await expect(panel).toBeHidden();
}

/** The phone's properties panel rests low; its handle raises it to reach the lower controls. */
async function expandPeek(page: Page) {
	if (sizeOf(test.info()) !== "phone") return;
	const handle = page.getByRole("region", { name: "Selected" }).getByRole("button", { name: "Expand" });
	await handle.click();
	await expect(
		page.getByRole("region", { name: "Selected" }).getByRole("button", { name: "Collapse" }),
	).toHaveAttribute("aria-expanded", "true");
}

/** + Add from the one + Add in the top bar, at every size (A3). */
async function add(page: Page, label: string) {
	if (sizeOf(test.info()) === "phone") await closePeek(page);
	await page.getByRole("button", { name: "Add", exact: true }).click();
	const panel = page.getByRole("dialog", { name: "Add to the map" });
	await panel.getByRole("button", { name: label, exact: true }).click();
	await expect(panel).toBeHidden();
}

/** Select an item from the list in whichever form the screen size has. */
async function choose(page: Page, label: RegExp) {
	if (sizeOf(test.info()) === "phone") {
		// Choosing an item closes the list sheet (Task 23).
		await page.getByRole("button", { name: "List" }).click();
		await page.getByRole("dialog", { name: "Everything on the map" }).getByRole("button", { name: label }).click();
	} else {
		await page
			.getByRole("navigation", { name: "Everything on the map" })
			.first()
			.getByRole("button", { name: label })
			.click();
	}
}

test.describe("read-only map", () => {
	test.beforeEach(() => seedLayout());

	test("a fixture never published says No planogram yet", async ({ page }) => {
		await page.goto("/layout");
		await hydrated(page);
		const at = await centreOf(page, '[data-fixture-name="Table 1"]');
		await page.mouse.click(at.x, at.y);
		await expect(page.getByText("No planogram yet").filter({ visible: true })).toBeVisible();
		await expect(page.getByRole("link", { name: "Edit planogram" }).filter({ visible: true })).toBeVisible();
	});

	test("the fixture card never covers the zoom buttons", async ({ page }) => {
		test.skip(sizeOf(test.info()) !== "tablet", "zoom buttons show on tablet only with a card beside the map");
		await page.goto("/layout");
		await hydrated(page);
		const at = await centreOf(page, '[data-fixture-name="Table 1"]');
		await page.mouse.click(at.x, at.y);
		await expect(page.getByRole("link", { name: "Edit planogram" }).filter({ visible: true })).toBeVisible();
		for (const name of ["Zoom in", "Zoom out", "Fit to screen"]) {
			const button = page.getByRole("button", { name });
			await expect(button).toBeVisible();
			const box = (await button.boundingBox())!;
			// The press lands on the button itself, not on the card above it.
			const hit = await page.evaluate(
				([x, y, label]) => document.elementFromPoint(x as number, y as number)?.closest("button")?.getAttribute("aria-label") === label,
				[box.x + box.width / 2, box.y + box.height / 2, name],
			);
			expect(hit, `${name} is under the card`).toBe(true);
		}
		await page.getByRole("button", { name: "Zoom in" }).click();
	});

	test("fills the content area beside the navigation on wide screens", async ({ page }) => {
		test.skip(sizeOf(test.info()) === "phone", "Phones are a single column anyway.");
		await page.goto("/layout");
		const content = (await page.locator("#content").boundingBox())!;
		const shown = (await map(page).boundingBox())!;
		// On desktop the list of everything sits beside the map (UX audit U7), 16 px apart.
		const list = page.getByRole("navigation", { name: "Everything on the map" });
		const beside = (await list.isVisible()) ? (await list.boundingBox())!.width + 16 : 0;
		// The content area has 32 px of padding a side at tablet and desktop widths.
		expect(shown.width + beside).toBeGreaterThan(content.width - 80);
	});

	test("Edit starts editing in the same place, where + Add appears; Done comes back (A3, DECISIONS 11-11)", async ({ page }) => {
		await page.goto("/layout");
		await hydrated(page);
		await expect(page.getByRole("button", { name: "Add", exact: true })).toHaveCount(0);
		await page.getByRole("button", { name: "Edit" }).click();
		await page.getByRole("button", { name: "Add", exact: true }).click();
		const panel = page.getByRole("dialog", { name: "Add to the map" });
		await expect(panel).toBeVisible();
		await expect(page).toHaveURL(/\/layout$/);
		await panel.getByRole("button", { name: "Rack", exact: true }).click();
		await saved(page);
		await page.getByRole("button", { name: "Save and leave" }).click();
		await expect(page.getByRole("button", { name: "Edit" })).toBeVisible();
		await expect(page.locator('[data-fixture-name="Rack 1"]')).toHaveCount(1);
	});

	test("leaving the embedded editor by a nav link saves what was still waiting (client navigation fires no beforeunload)", async ({ page }) => {
		test.skip(sizeOf(test.info()) === "phone", "The editor covers the phone's tabs, so there is no link to click.");
		await page.goto("/layout");
		await hydrated(page);
		await page.getByRole("button", { name: "Edit" }).click();
		await page.getByRole("button", { name: "Add", exact: true }).click();
		await page.getByRole("dialog", { name: "Add to the map" }).getByRole("button", { name: "Rack", exact: true }).click();
		// No wait for "Saved": the 600 ms pause is still running when the link is clicked.
		await page.getByRole("link", { name: "Products", exact: true }).filter({ visible: true }).click();
		await expect(page).toHaveURL(/\/products/);
		await expect.poll(async () => (await layoutCounts(HOME_STORE)).fixtures, { timeout: 10_000 }).toBe(2);
	});
});

test.describe("first-time setup", () => {
	test.beforeEach(async () => resetLayout());

	test("a rectangle outline is created and survives a reload", async ({ page }) => {
		await page.goto("/layout");
		await page.getByRole("link", { name: "Set up your store layout" }).click();
		const setup = page.getByRole("dialog", { name: "Set up your store" });
		await setup.getByRole("button", { name: "Create outline" }).click();
		await expect(setup).toBeHidden();
		await saved(page);
		await page.reload();
		await expect(page.getByRole("dialog", { name: "Set up your store" })).toBeHidden();
		await expect(page.locator("[data-outline]")).toBeVisible();
	});

	test("a custom outline is drawn corner by corner", async ({ page }) => {
		await page.goto("/layout/edit");
		await page.getByRole("button", { name: "Store outline" }).click();
		const box = (await map(page).boundingBox())!;
		// Kept clear of the drawing bar along the top and the zoom buttons at the bottom right.
		const corners = [
			[0.25, 0.35],
			[0.7, 0.35],
			[0.7, 0.55],
			[0.5, 0.55],
			[0.5, 0.75],
			[0.25, 0.75],
			[0.25, 0.35],
		];
		for (const [fx, fy] of corners) await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy);
		await expect(page.locator("[data-outline]")).toBeVisible();
		await saved(page);
	});
});

test.describe("editing", () => {
	test.beforeEach(async () => seedLayout());

	test("an overlapping drop snaps back and names the blocker", async ({ page }) => {
		await page.goto("/layout/edit");
		await hydrated(page);
		// Added at the overview, the rack lands on the store floor, so it drags straight away.
		await add(page, "Rack");
		await expect(fixtureShape(page, "Rack 1")).toBeVisible();
		await closePeek(page);
		const before = await fixtureShape(page, "Rack 1").getAttribute("transform");
		await drag(
			page,
			await centreOf(page, '[data-fixture-name="Rack 1"]'),
			await centreOf(page, '[data-fixture-name="Table 1"]'),
		);
		// On the editor's save status (the phone and the wide bar each hold one; one is showing).
		await expect(page.getByText("Blocked by Table 1.", { exact: true }).filter({ visible: true })).toBeVisible();
		await expect(fixtureShape(page, "Rack 1")).toHaveAttribute("transform", before!);
	});

	test("a move can be undone and redone, and is saved", async ({ page }) => {
		await page.goto("/layout/edit");
		await hydrated(page);
		const before = await fixtureShape(page, "Table 1").getAttribute("transform");
		const from = await centreOf(page, '[data-fixture-name="Table 1"]');
		await drag(page, from, { x: from.x, y: from.y + 60 });
		await expect(fixtureShape(page, "Table 1")).not.toHaveAttribute("transform", before!);
		await page.getByRole("button", { name: "Undo" }).click();
		await expect(fixtureShape(page, "Table 1")).toHaveAttribute("transform", before!);
		await page.getByRole("button", { name: "Redo" }).click();
		const after = await fixtureShape(page, "Table 1").getAttribute("transform");
		expect(after).not.toBe(before);
		await saved(page);
		await page.reload();
		await expect(fixtureShape(page, "Table 1")).toHaveAttribute("transform", after!);
	});

	test("a lower table and a second rack side can be added from the panel", async ({ page }) => {
		await page.goto("/layout/edit");
		await choose(page, /Table 1/);
		await expandPeek(page);
		await page.getByRole("button", { name: "Lower table on the front" }).click();
		await expect(fixtureShape(page, "Table 1 · Front")).toBeVisible();

		await add(page, "Rack");
		await expandPeek(page);
		await page.getByRole("button", { name: "Back", exact: true }).click();
		// The grids are folded behind one line that counts the sides (DECISIONS 11-11).
		const grids = page.getByRole("button", { name: "Planogram grid 2 sides" }).filter({ visible: true });
		await grids.click();
		await expect(page.getByText("Back grid").filter({ visible: true })).toBeVisible();
		await saved(page);
	});

	test("widening a table widens its grid", async ({ page }) => {
		await page.goto("/layout/edit");
		await choose(page, /Table 1/);
		await expandPeek(page);
		const feet = page.getByRole("textbox", { name: "Width, feet" }).filter({ visible: true });
		await feet.fill("8");
		await feet.press("Enter");
		// The folded grid's line follows the table (DECISIONS 11-11).
		await expect(page.getByRole("button", { name: "Planogram grid 8 ft × 3 rows" }).filter({ visible: true })).toBeVisible();
		await saved(page);
	});

	test("Done returns to a map nobody can drag", async ({ page }) => {
		await page.goto("/layout/edit");
		await page.getByRole("button", { name: "Save and leave" }).click();
		await page.waitForURL("**/layout");
		await hydrated(page);
		const before = await fixtureShape(page, "Table 1").getAttribute("transform");
		const from = await centreOf(page, '[data-fixture-name="Table 1"]');
		await drag(page, from, { x: from.x + 80, y: from.y });
		await expect(fixtureShape(page, "Table 1")).toHaveAttribute("transform", before!);
		// No edit began, so nothing is saving either.
		await expect(page.getByRole("status").filter({ hasText: /Saving|Saved/ })).toHaveCount(0);
	});
});

test.describe("touch", () => {
	test.beforeEach(async () => seedLayout());

	test("pinching zooms, and a pinch during a drag moves nothing", async ({ page }) => {
		test.skip(sizeOf(test.info()) === "desktop", "touch sizes only");
		await page.goto("/layout/edit");
		const cdp = await page.context().newCDPSession(page);
		const box = (await map(page).boundingBox())!;
		const world = page.locator("svg[role=img] > g").first();
		const zoomBefore = await world.getAttribute("transform");
		const table = await centreOf(page, '[data-fixture-name="Table 1"]');
		const tableBefore = await fixtureShape(page, "Table 1").getAttribute("transform");

		const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number; id: number }[]) =>
			cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id })) });

		// One finger starts dragging the table, a second lands and spreads.
		await touch("touchStart", [{ ...table, id: 1 }]);
		await touch("touchMove", [{ x: table.x + 20, y: table.y, id: 1 }]);
		// High on the map: a selected table opens a sheet over the lower part on a phone.
		const second = { x: box.x + box.width * 0.8, y: box.y + box.height * 0.2 };
		await touch("touchStart", [
			{ x: table.x + 20, y: table.y, id: 1 },
			{ ...second, id: 2 },
		]);
		// Spread in small steps, as a hand does: a single jump is only the first reading.
		for (let i = 1; i <= 10; i++) {
			await touch("touchMove", [
				{ x: table.x + 20 - i * 4, y: table.y - i * 2, id: 1 },
				{ x: second.x + i * 4, y: second.y - i * 4, id: 2 },
			]);
			await page.waitForTimeout(16);
		}
		await touch("touchEnd", []);

		await expect(world).not.toHaveAttribute("transform", zoomBefore!);
		await expect(fixtureShape(page, "Table 1")).toHaveAttribute("transform", tableBefore!);
	});
});

test.describe("saving", () => {
	test.beforeEach(async () => seedLayout());

	test("rapid nudges never have two saves in flight", async ({ page }) => {
		test.skip(sizeOf(test.info()) !== "desktop", "keyboard shortcuts are desktop");
		let inFlight = 0;
		let most = 0;
		// Saves are the server-action posts carrying a change set; fetches on focus are not.
		const isSave = (request: { method(): string; headers(): Record<string, string>; postData(): string | null }) =>
			request.method() === "POST" &&
			Boolean(request.headers()["next-action"]) &&
			(request.postData() ?? "").includes("expectedVersion");
		page.on("request", (request) => {
			if (isSave(request)) most = Math.max(most, ++inFlight);
		});
		const done = (request: { method(): string; headers(): Record<string, string>; postData(): string | null }) => {
			if (isSave(request)) inFlight--;
		};
		page.on("requestfinished", done);
		page.on("requestfailed", done);

		await page.goto("/layout/edit");
		await page.locator('[data-fixture-name="Table 1"]').click();
		for (let i = 0; i < 20; i++) {
			await page.keyboard.press("ArrowRight");
			await page.waitForTimeout(80);
		}
		await saved(page);
		expect(most).toBe(1);
	});

	test("a store switched in another tab stops this tab from saving (Review Focus 1)", async ({ page, context }) => {
		test.skip(sizeOf(test.info()) !== "desktop", "one size is enough");
		await resetLayout(SECOND_STORE);
		await page.goto("/layout/edit");
		const other = await context.newPage();
		await other.goto("/products");
		await switchStore(other, SECOND_STORE);
		try {
			await page.locator('[data-fixture-name="Table 1"]').click();
			// The editor reloads on its own, so the next page load is the proof.
			const reloaded = page.waitForEvent("load", { timeout: 10_000 });
			await page.keyboard.press("ArrowRight");
			// On the editor's save status (no toast), with what it does next after it.
			await expect(page.getByRole("status").filter({ hasText: "You switched stores in another tab." }).filter({ visible: true })).toBeVisible({
				timeout: 10_000,
			});
			await reloaded;
			// Refused: nothing moved in the home store, nothing arrived in the other.
			expect(await layoutCounts(HOME_STORE)).toEqual({ fixtures: 1, table1X: 360 });
			expect((await layoutCounts(SECOND_STORE)).fixtures).toBe(0);
		} finally {
			await switchStore(other, HOME_STORE);
			await other.close();
		}
	});
});

test.describe("zone focus", () => {
	test.beforeEach(async () => {
		await seedLayout();
		// Its left part runs under Front tables, so a strip of it stays in view once Front tables is focused.
		const store = await storeId(HOME_STORE);
		const back = JSON.stringify([{ x: 200, y: 0 }, { x: 480, y: 0 }, { x: 480, y: 180 }, { x: 200, y: 180 }]);
		await sql()`insert into zones (id, store_id, name, type, color, points) values (${randomUUID()}, ${store}, 'Back wall', 'display', 'zone-2', ${back}::jsonb)`;
	});

	/** Whether a zone's row in the list is the current one. Below desktop the list is a sheet: it is opened to look, then closed. */
	async function rowIsCurrent(page: Page, name: RegExp): Promise<boolean> {
		const sheet = sizeOf(test.info()) !== "desktop";
		const list = sheet ? page.getByRole("dialog", { name: "Everything on the map" }) : page.getByRole("navigation", { name: "Everything on the map" }).first();
		if (sheet) await page.getByRole("button", { name: "List" }).click();
		const current = await list.getByRole("button", { name }).getAttribute("aria-current");
		if (sheet) {
			await list.getByRole("button", { name: "Close" }).click();
			await expect(list).toBeHidden();
		}
		return current === "true";
	}

	/** The middle of a zone's part that is in view: a strip of it can be off the map once another zone is focused. */
	async function visibleCentre(page: Page, selector: string) {
		const shape = (await page.locator(selector).first().boundingBox())!;
		const map = (await page.getByRole("img", { name: /^Store layout:/ }).boundingBox())!;
		const left = Math.max(shape.x, map.x);
		const right = Math.min(shape.x + shape.width, map.x + map.width);
		const top = Math.max(shape.y, map.y);
		const bottom = Math.min(shape.y + shape.height, map.y + map.height);
		return { x: (left + right) / 2, y: (top + bottom) / 2 };
	}

	test("tapping another zone in focus moves the focus, and the list's highlight with it", async ({ page }) => {
		await page.goto("/layout");
		await hydrated(page);
		const front = await centreOf(page, '[data-zone-name="Front tables"] polygon');
		await page.mouse.click(front.x, front.y);
		await expect(page.getByRole("heading", { level: 2, name: "Front tables" })).toBeVisible();
		expect(await rowIsCurrent(page, /^Front tables/)).toBe(true);

		const back = await visibleCentre(page, '[data-zone-name="Back wall"] polygon');
		await page.mouse.click(back.x, back.y);
		await expect(page.getByRole("heading", { level: 2, name: "Back wall" })).toBeVisible();
		expect(await rowIsCurrent(page, /^Back wall/)).toBe(true);
		expect(await rowIsCurrent(page, /^Front tables/)).toBe(false);
	});
});
