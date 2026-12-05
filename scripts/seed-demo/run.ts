// The seed, start to finish (spec §6). Images go up before the database
// changes and old ones come down after, so a failure at any point leaves a
// working demo: at worst some unused files, which the next run removes.

import { DEMO_EMAIL, DEMO_STORE, createDemoStore, findDemoStore, turnOffDemoTwoFactor } from "./target";

type Options = {
  isProduction: boolean;
  /** Production only: also create the five role accounts, which share the demo password. */
  withPeople?: boolean;
  confirm: (message: string) => Promise<boolean>;
};

export async function seedDemo({ isProduction, withPeople = false, confirm }: Options): Promise<void> {
  const where = isProduction ? "PRODUCTION" : "development";
  let found = await findDemoStore();
  if (!found) {
    if (isProduction) {
      throw new Error(`No store "${DEMO_STORE}" owned by ${DEMO_EMAIL} on production. Sign up that account on the live site, create the store, then run this again.`);
    }
    console.log(`Creating ${DEMO_EMAIL} and "${DEMO_STORE}" on development…`);
    await createDemoStore();
    found = await findDemoStore();
    if (!found) throw new Error("The demo store was created but can't be found.");
  }

  // A reseed replaces the whole catalog the store reads; a company store's is the company's, shared by all its stores.
  const { companyOfStoreCatalog } = await import("@/lib/catalog/store-kind");
  if ((await companyOfStoreCatalog(found.storeId)) !== null) {
    throw new Error(`The demo store "${DEMO_STORE}" is a company store; reseeding would replace the company's catalog. Use a standalone store.`);
  }

  console.log(`${where} · store "${DEMO_STORE}" (owner ${DEMO_EMAIL}) · ${found.productCount} products now`);
  // Development always seeds the people; production only on an explicit opt-in,
  // since the accounts share DEMO_PASSWORD (docs/DECISIONS.md, 2026-11-12).
  const seedPeople = !isProduction || withPeople;
  const { DEMO_PEOPLE, checkDemoPeople, seedDemoPeople } = await import("./people");
  const emails = DEMO_PEOPLE.map((p) => `  ${p.email}`).join("\n");
  const accounts = seedPeople && isProduction ? `\nThese accounts will be created or moved into their roles, all with the demo password:\n${emails}\n` : "";
  if (isProduction && !(await confirm(`Everything in this store will be replaced.${accounts}Type "seed production" to go on: `))) {
    console.log("Stopped. Nothing changed.");
    return;
  }

  await turnOffDemoTwoFactor(found.storeId);

  // Before anything is replaced: an account that may not be ours stops the run here, with the catalog untouched
  // ("Nothing was changed" is true of that refusal only). The answer goes on to seedDemoPeople so ownership is asked once.
  const existing = seedPeople ? await checkDemoPeople(found.storeId, { isProduction }) : undefined;

  const { withStore } = await import("@/lib/db/with-store");
  const { deleteImagesQuietly, listImages } = await import("@/lib/products/images");
  const { buildDemo, demoStatements } = await import("./build");
  const { clearDemoStock, seedDemoStock } = await import("./stock");

  const { catalogIdFor } = await import("@/lib/db/with-catalog");
  const catalogId = await catalogIdFor(found.storeId);
  const plan = buildDemo(found.storeId, catalogId);
  // Old reports can't be deleted through the store's role, so they go first; the new logs are written after the catalog,
  // through the same submit the upload screen uses, so the ledger matches the numbers.
  await clearDemoStock(found.storeId);
  await withStore(found.storeId, demoStatements(found.storeId, catalogId, plan));
  const logs = await seedDemoStock(found.storeId, DEMO_EMAIL, plan);

  // The demo has no images any more (Week 6.5 spec §4.6), so every file in the
  // store goes: the old seed- SVGs and users' uploads, on purpose, since a
  // reseed replaces every product. Uploads now land under the catalog (0.7.3 spec §5), so that prefix is swept too.
  const stale = [...(await listImages(`stores/${found.storeId}/products/`)), ...(await listImages(`catalogs/${catalogId}/products/`))];
  await deleteImagesQuietly(stale);

  // One account per built-in role, so a walkthrough can sign in as each (spec 0.7, 4.10).
  // A sign-up that fails here comes after the catalog was replaced: that part stays done, and a re-run finishes the people.
  const people = seedPeople ? await seedDemoPeople(found.storeId, { isProduction, existing }) : 0;

  // Seven tasks over two planograms and a Quick Adjust; written last because the map above is new on every reseed (0.8.1).
  const { seedDemoTasks } = await import("./tasks");
  const tasks = await seedDemoTasks(found.storeId, DEMO_EMAIL);
  // This week's VM schedule, Mon-Fri, two days linked to demo tasks (0.8.2); after the tasks, which it links.
  const { seedDemoSchedule } = await import("./schedule");
  const days = await seedDemoSchedule(found.storeId, DEMO_EMAIL);

  const floor = plan.locations.filter((l) => l.faceId).length;
  console.log(`Done: ${plan.products.length} products, ${plan.categories.length} categories, ${logs} weekly logs, ${floor} floor places, ${plan.locations.length - floor} bin places, ${stale.length} old images removed, ${tasks} tasks, ${days} schedule days, ${seedPeople ? `${people} role accounts in place` : "role accounts skipped (production needs --with-people)"}.`);
}
