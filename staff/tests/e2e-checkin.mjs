// End-to-end check of the pass + check-in pages against the LOCAL Supabase stack, fake data only.
// Not part of `pnpm test` (needs Docker + Chromium). Run: pnpm exec supabase start; node staff/tests/e2e-checkin.mjs
// Resets the local database. Serves staff/public with the real _headers CSP (Supabase host swapped for local).
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import assert from "node:assert/strict";

const REPO = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const ROOT = path.join(REPO, "staff/public");
const OUT = process.env.E2E_OUT ?? fs.mkdtempSync(path.join((await import("node:os")).tmpdir(), "ysa-e2e-"));
const st = JSON.parse(execSync("pnpm exec supabase status -o json", { cwd: REPO, encoding: "utf8" }));
const API = st.API_URL; assert.match(API, /^http:\/\/127\.0\.0\.1/);
const PUB = st.PUBLISHABLE_KEY, SERVICE = st.SERVICE_ROLE_KEY, ANON = st.ANON_KEY;
const PW = "test-password-123";

async function call(p, { key = ANON, token, method = "GET", body, prefer = "return=representation", headers = {} } = {}) {
  const r = await fetch(API + p, { method, headers: { apikey: key, Authorization: `Bearer ${token ?? key}`,
    "Content-Type": "application/json", Prefer: prefer, ...headers }, body: body === undefined ? undefined : (body instanceof Uint8Array ? body : JSON.stringify(body)) });
  const t = await r.text(); return { status: r.status, data: t ? JSON.parse(t) : null };
}
async function user(email) {
  const r = await call("/auth/v1/admin/users", { key: SERVICE, method: "POST", body: { email, password: PW, email_confirm: true } });
  return r.data.id;
}

// ---- fake data ----
execSync("pnpm exec supabase db reset", { cwd: REPO, stdio: "ignore" });
// The duplicate guard is NOT on live (user skipped it); load the draft locally so the page's
// duplicate handling (still in checkin.js, inactive without it) keeps being tested.
execSync("docker exec -i supabase_db_BOTSWANA-YSA psql -U postgres -v ON_ERROR_STOP=1 -q",
  { cwd: REPO, input: fs.readFileSync(path.join(REPO, "supabase/drafts/checkin_duplicate_guard.sql")) });
const orgId = await user("organiser@example.test");
const volId = await user("volunteer@example.test");
await call("/rest/v1/staff", { key: SERVICE, method: "POST", body: [{ user_id: orgId, role: "organiser" }, { user_id: volId, role: "volunteer" }] });
const people = [
  ["KAGISO MOLEFE", "Kags", "YSA-2026-000001"], ["Test Neo Dube", null, "YSA-2026-000002"],
  ["test neo  dube", null, "YSA-2026-000003"], ["Lesedi Phiri", null, "YSA-2026-000004"],
];
for (const [i, [full_name, preferred_name, registration_number]] of people.entries()) {
  const r = await call("/rest/v1/registrations", { key: SERVICE, method: "POST", prefer: "return=minimal", body: {
    full_name, preferred_name, registration_number, phone: `+267 71 000 00${i}`, dob: "2000-01-01",
    email: `p${i}@example.test`, payment_reference: "FAKE", branch_ward: "Test Ward", stake: "Gaborone Stake",
    allergy: i === 0 ? "Peanuts" : "None", diet: "None", emergency_name: "Test Parent", emergency_phone: "+267 72 000 000",
    relationship: "Mother", profile_photo_path: i === 0 ? "test/kagiso.png" : null, verified: true } });
  assert.equal(r.status, 201, JSON.stringify(r.data));
}
// fake photo
const photo = await fetch(`${API}/storage/v1/object/profile-photos/test/kagiso.png`, { method: "POST",
  headers: { apikey: SERVICE, Authorization: `Bearer ${SERVICE}`, "Content-Type": "image/png" },
  body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkqPcFAAH/AXvH0FkAAAAASUVORK5CYII=", "base64") });
console.log("photo upload", photo.status);
const regs = (await call("/rest/v1/registrations?select=full_name,pass_token&order=registration_number", { key: SERVICE })).data;

// ---- static server with the real _headers CSP, Supabase host swapped for the local one ----
const headers = Object.fromEntries(fs.readFileSync(path.join(ROOT, "_headers"), "utf8").split("\n\n")[0].split("\n").slice(1)
  .map((l) => l.trim()).filter(Boolean).map((l) => [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1).trim()]));
headers["Content-Security-Policy"] = headers["Content-Security-Policy"]
  .replaceAll("https://aqgwttwucetkpzceuitx.supabase.co", API).replaceAll("wss://aqgwttwucetkpzceuitx.supabase.co", "ws://127.0.0.1:54321");
const types = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png" };
const server = http.createServer((req, res) => {
  const u = new URL(req.url, "http://x");
  if (u.pathname === "/config.js") {
    res.writeHead(200, { "Content-Type": "text/javascript", ...headers });
    return res.end(`window.APP_CONFIG = { SUPABASE_URL: "${API}", SUPABASE_PUBLISHABLE_KEY: "${PUB}" };`);
  }
  let f = path.join(ROOT, u.pathname === "/" ? "index.html" : u.pathname);
  if (!path.extname(f)) f += ".html";
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": types[path.extname(f)] ?? "application/octet-stream", ...headers });
  fs.createReadStream(f).pipe(res);
}).listen(8790);
const BASE = "http://localhost:8790";

const browser = await chromium.launch();
const problems = [];
async function newPage(viewport = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, permissions: ["camera"] });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${page.url()}: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push(`${page.url()}: ${e.message}`));
  return page;
}
async function signIn(page, email) {
  await page.goto(`${BASE}/?next=/checkin`);
  await page.fill("#email", email); await page.fill("#password", PW);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => u.pathname === "/checkin");
  await page.waitForFunction(() => /checked in/.test(document.getElementById("counter").textContent));
}

// ---- 1. pass page ----
const p = await newPage();
const lesedi = regs.find((r) => r.full_name === "Lesedi Phiri");
await p.goto(`${BASE}/pass?t=${lesedi.pass_token}`);
await p.waitForSelector("#pass:not(.hidden)");
assert.equal((await p.textContent("h1")).replace(/\s+/g, " ").trim(), "Lesedi Phiri");
assert.equal(await p.textContent("#number"), "YSA-2026-000004");
assert.equal(await p.textContent("#state"), "Not checked in yet");
await p.screenshot({ path: path.join(OUT, "pass.png"), fullPage: true });
const qrPng = await p.locator("#qr").screenshot();
const neoTok = regs.find((r) => r.full_name === "Test Neo Dube").pass_token;
await p.goto(`${BASE}/pass?t=${neoTok}`);
await p.waitForSelector("#pass:not(.hidden)");
const neoQrPng = await p.locator("#qr").screenshot();
await p.goto(`${BASE}/pass?t=${"0".repeat(32)}`);
await p.waitForSelector("#status.error");
const notFound = await p.textContent("#status");
await p.goto(`${BASE}/pass?t=abc`);
await p.waitForSelector("#status.error");
console.log("pass page OK |", notFound);

// ---- 2. volunteer ----
const v = await newPage();
await signIn(v, "volunteer@example.test");
assert.equal(await v.textContent("#counter"), "0 / 4 checked in");
await v.fill("#q", "kagiso"); // results appear while typing, no Enter
await v.waitForSelector(".result");
await v.locator(".result").first().click();
await v.waitForSelector("#person:not(.hidden)");
assert.ok(await v.isVisible("#checkin"), "from a search list, staff still tap Check in");
assert.equal(await v.textContent("#name"), "Kags Molefe");
assert.equal(await v.textContent("#allergy"), "Peanuts");
await v.waitForSelector("#photo:not(.hidden)");
await v.click("#checkin");
await v.waitForFunction(() => /Hand over/.test(document.getElementById("action-msg").textContent));
await v.waitForFunction(() => document.getElementById("counter").textContent === "1 / 4 checked in");
assert.ok(await v.isHidden("#checkin"));
assert.ok(await v.isHidden("#undo"), "volunteer has no undo");
await v.screenshot({ path: path.join(OUT, "checkin-done.png"), fullPage: true });
await v.click("#next");
await v.fill("#q", "neo");
await v.waitForFunction(() => document.querySelectorAll(".result").length === 2);
assert.equal(await v.locator(".result").count(), 2);
await v.locator(".result").first().click();
await v.waitForSelector("#dup:not(.hidden)");
assert.ok(await v.isHidden("#checkin"), "volunteer cannot check in a duplicate");
assert.match(await v.textContent("#dup"), /call an organiser/);
await v.screenshot({ path: path.join(OUT, "checkin-duplicate-volunteer.png"), fullPage: true });
// DB refuses too (page bypassed)
const volTok = await v.evaluate(async () => (await window.supabase.createClient(window.APP_CONFIG.SUPABASE_URL, window.APP_CONFIG.SUPABASE_PUBLISHABLE_KEY).auth.getSession()).data.session.access_token);
const neo = (await call("/rest/v1/registrations?select=id&registration_number=eq.YSA-2026-000002", { key: SERVICE })).data[0];
const direct = await call("/rest/v1/rpc/check_in", { method: "POST", token: volTok, body: { registration_id: neo.id } });
assert.equal(direct.status, 403); console.log("volunteer direct check_in on duplicate:", direct.status, direct.data.hint);

// ---- 3. scan mode with a fake camera: auto check-in, camera comes back, no re-read ----
await v.click("#next");
const toUrl = (png) => "data:image/png;base64," + png.toString("base64");
await v.evaluate((src) => {
  window.__qr = src; // the test swaps what the "camera" shows
  navigator.mediaDevices.getUserMedia = async () => {
    const c = document.createElement("canvas"); c.width = 640; c.height = 480;
    const g = c.getContext("2d");
    const img = new Image();
    setInterval(() => {
      if (img.src !== window.__qr) img.src = window.__qr;
      g.fillStyle = "#777"; g.fillRect(0, 0, 640, 480);
      if (img.complete && img.naturalWidth) g.drawImage(img, 170, 90, 300, 300);
    }, 50);
    return c.captureStream(15);
  };
}, toUrl(qrPng));
await v.click("#scan");
await v.waitForSelector("#person:not(.hidden)", { timeout: 15000 });
assert.equal(await v.textContent("#number"), "YSA-2026-000004");
assert.ok(await v.isHidden("#video"), "camera stopped after a scan");
console.log("scan OK, decoder:", await v.evaluate(() => ("BarcodeDetector" in window ? "BarcodeDetector" : "jsQR")));
await v.waitForFunction(() => /Hand over/.test(document.getElementById("action-msg").textContent));
await v.waitForFunction(() => document.getElementById("counter").textContent === "2 / 4 checked in");
assert.ok(await v.isHidden("#checkin"), "no tap needed after a scan");
await v.screenshot({ path: path.join(OUT, "scan-auto-checkin.png"), fullPage: true });
assert.equal((await v.textContent("#next")).trim(), "Scan next person");
await v.click("#next");
await v.waitForSelector("#video:not(.hidden)");
await v.waitForTimeout(2500);
assert.ok(await v.isHidden("#person"), "same pass still in view is not read again");
// next participant: a possible duplicate is shown, not checked in
await v.evaluate((src) => { window.__qr = src; }, toUrl(neoQrPng));
await v.waitForSelector("#person:not(.hidden)", { timeout: 15000 });
assert.equal(await v.textContent("#number"), "YSA-2026-000002");
await v.waitForFunction(() => /possible duplicate/i.test(document.getElementById("action-msg").textContent));
assert.ok(await v.isHidden("#checkin"));
assert.equal(await v.textContent("#counter"), "2 / 4 checked in");
await v.screenshot({ path: path.join(OUT, "scan-duplicate.png"), fullPage: true });
// pass page now shows checked in
await p.goto(`${BASE}/pass?t=${lesedi.pass_token}`);
await p.waitForSelector("#pass:not(.hidden)");
assert.equal((await p.textContent("#state")).trim(), "Checked in");

// ---- 4. organiser: duplicate override + undo ----
const o = await newPage();
await signIn(o, "organiser@example.test");
await o.fill("#q", "YSA-2026-000002");
await o.waitForSelector(".result");
await o.locator(".result").first().click();
await o.waitForSelector("#dup:not(.hidden)");
assert.equal((await o.textContent("#checkin")).trim(), "Check in anyway");
await o.click("#checkin");
await o.waitForFunction(() => document.getElementById("counter").textContent === "3 / 4 checked in");
o.once("dialog", (d) => d.accept());
await o.click("#undo");
await o.waitForFunction(() => document.getElementById("counter").textContent === "2 / 4 checked in");
await o.screenshot({ path: path.join(OUT, "checkin-organiser.png"), fullPage: true });

// ---- 4b. not on the verified list: volunteer can't check in; organiser verifies and checks in ----
const late = await call("/rest/v1/registrations", { key: SERVICE, method: "POST", prefer: "return=minimal", body: {
  full_name: "Test Unverified Person", registration_number: "YSA-2026-000009", phone: "+267 71 000 009", dob: "2000-01-01",
  email: "late@example.test", branch_ward: "Test Ward", stake: "Gaborone Stake" } });
assert.equal(late.status, 201);
await v.click("#next");
await v.fill("#q", "unverified");
await v.waitForSelector(".result .not-verified");
await v.locator(".result").first().click();
await v.waitForSelector("#person:not(.hidden)");
assert.equal(await v.textContent("#state"), "Not verified");
assert.ok(await v.isHidden("#checkin"), "volunteer: no check-in for unverified");
assert.ok(await v.isHidden("#verify"), "volunteer: cannot verify");
await o.click("#next");
await o.fill("#q", "unverified");
await o.waitForSelector(".result .not-verified");
await o.locator(".result").first().click();
await o.waitForSelector("#verify:not(.hidden)");
assert.ok(await o.isHidden("#checkin"));
o.once("dialog", (d) => d.accept());
await o.click("#verify");
await o.waitForFunction(() => /Hand over/.test(document.getElementById("action-msg").textContent));
await o.waitForFunction(() => document.getElementById("counter").textContent === "3 / 5 checked in");
await o.screenshot({ path: path.join(OUT, "checkin-verify.png"), fullPage: true });

// ---- 5. not signed in -> sent to sign-in ----
const anon = await newPage();
await anon.goto(`${BASE}/checkin`);
await anon.waitForURL(/\?next=%2Fcheckin/);

console.log("problems:", problems.length ? problems : "none");
await browser.close(); server.close();
