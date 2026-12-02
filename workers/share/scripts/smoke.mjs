// Smoke test against a running share Worker (spec 0.7.6 print-share section 8).
//   node scripts/smoke.mjs <base url> <valid token> <ended token>
// e.g. node scripts/smoke.mjs http://localhost:8787 <43-char token> <43-char ended token>
// Cloudflare counts limits per location, so "no 429 in 21 hits" is a warning, not a failure.

const [base, valid, ended] = process.argv.slice(2);
if (!base || !valid || !ended) {
  console.error("usage: node scripts/smoke.mjs <base url> <valid token> <ended token>");
  process.exit(2);
}

const failures = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};
const get = (path, init) => fetch(base + path, { redirect: "manual", ...init });

check((await get("/api/anything")).status === 404, "bad path is 404");
check((await get(`/s/${valid}`, { method: "POST" })).status === 405, "POST is 405");

// Uses up this IP's page allowance for a minute, so the 200/404 checks wait it out.
const statuses = [];
for (let i = 0; i < 21; i++) statuses.push((await get(`/s/${ended}`)).status);
if (statuses.includes(429)) check(true, "21 page hits include a 429");
else console.warn("warn 21 page hits produced no 429 (limits count per location)");

console.log("waiting 61 s for the limit to reset");
await new Promise((r) => setTimeout(r, 61000));
const page = await get(`/s/${valid}`);
const html = await page.text();
check(page.status === 200, "valid token is 200");
check(html.includes("data-print-root"), "valid token shows the planogram (not the closed-gate notice)");
const asset = /(?:href|src)="(\/_next\/static\/[^"?]+\.(?:css|js))/.exec(html);
check(asset !== null && (await get(asset[1])).status === 200, `page asset ${asset ? asset[1] : "(none found)"} is 200 through the Worker`);
check((await get(`/s/${ended}`)).status === 404, "ended token is 404");

console.log(failures.length ? `\n${failures.length} failed` : "\nall ok");
process.exit(failures.length ? 1 : 0);
