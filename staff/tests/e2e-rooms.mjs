// End-to-end check of the Verified attendees and Room pairs pages, LOCAL stack, fake data only.
// Not part of `pnpm test` (needs Docker + Chromium). Run: pnpm exec supabase start; node staff/tests/e2e-rooms.mjs
// Resets the local database.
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

// ---- fake data: 7 women, 4 men, all unverified at first ----
execSync("pnpm exec supabase db reset", { cwd: REPO, stdio: "ignore" });
const orgId = await user("organiser@example.test");
const volId = await user("volunteer@example.test");
await call("/rest/v1/staff", { key: SERVICE, method: "POST", body: [{ user_id: orgId, role: "organiser" }, { user_id: volId, role: "volunteer" }] });
const wards = ["Test Ward A", "Test Ward B", "Test Ward C"];
const stakes = ["Gaborone Botswana Stake", "Kanye Botswana District", "Francistown Botswana District"];
const people = [];
for (let i = 0; i < 11; i++) {
  people.push({ full_name: `Test ${i < 7 ? "Woman" : "Man"} ${String.fromCharCode(65 + i)}`, registration_number: `YSA-2026-0000${10 + i}`,
    gender: i < 7 ? "Female" : "Male", dob: `${1995 + (i % 6)}-03-01`, email: `p${i}@example.test`,
    branch_ward: wards[i % 3], stake: stakes[i % 3] });
}
const ins = await call("/rest/v1/registrations", { key: SERVICE, method: "POST", prefer: "return=minimal", body: people });
assert.equal(ins.status, 201, JSON.stringify(ins.data));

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
  page.on("response", (r) => { if (r.status() === 404) problems.push(`404: ${r.url()}`); });
  return page;
}
async function signIn(page, email) {
  await page.goto(`${BASE}/?next=/checkin`);
  await page.fill("#email", email); await page.fill("#password", PW);
  await page.click("button[type=submit]");
  await page.waitForURL((u) => u.pathname === "/checkin");
  await page.waitForFunction(() => /checked in/.test(document.getElementById("counter").textContent));
}


const o = await newPage({ width: 900, height: 1100 });
await signIn(o, "organiser@example.test");

// ---- Verified attendees: tick 10 of 11 (Man K stays unverified) ----
await o.goto(`${BASE}/verify`);
await o.waitForFunction(() => /0 verified of 11 registered/.test(document.getElementById("counts").textContent));
const boxes = o.locator("#list input[type=checkbox]");
assert.equal(await boxes.count(), 11);
for (let i = 0; i < 11; i++) {
  const label = await o.locator("#list li").nth(i).textContent();
  if (/Man K/.test(label)) continue;
  await boxes.nth(i).check();
  await o.waitForFunction((n) => new RegExp(`^${n} verified`).test(document.getElementById("counts").textContent), (await o.locator("#list input:checked").count()));
}
await o.waitForFunction(() => /10 verified of 11 registered \(7 women, 3 men\)/.test(document.getElementById("counts").textContent));
await o.selectOption("#show", "no");
assert.equal(await o.locator("#list li").count(), 1);
await o.screenshot({ path: path.join(OUT, "verify.png"), fullPage: true });

// ---- Add a person who did not register (gender not confirmed) ----
await o.click("text=Add a person who did not register");
await o.waitForURL((u) => u.pathname === "/person");
await o.fill("input[name=full_name]", "Test Walk In");
await o.selectOption("select[name=gender]", "Female");
await o.fill("input[name=stake]", "Kanye Botswana District");
await o.click("button[type=submit]");
await o.waitForFunction(() => /Added Test Walk In/.test(document.getElementById("msg").textContent));
await o.screenshot({ path: path.join(OUT, "person.png"), fullPage: true });
await o.goto(`${BASE}/verify`);
await o.waitForFunction(() => /11 verified of 12 registered \(8 women, 3 men\)/.test(document.getElementById("counts").textContent));
await o.selectOption("#show", "gender");
assert.equal(await o.locator("#list li").count(), 1);
assert.match(await o.textContent("#list"), /Test Walk In.*added by organisers.*gender not confirmed/);
// edit: capture a phone number
await o.click("#list a.meta");
await o.waitForSelector("input[name=full_name]");
assert.equal(await o.inputValue("input[name=full_name]"), "Test Walk In");
await o.fill("input[name=phone]", "+267 71 000 999");
await o.click("button[type=submit]");
await o.waitForFunction(() => document.getElementById("msg").textContent === "Saved.");

// ---- Room pairs ----
await o.goto(`${BASE}/rooms`);
await o.waitForFunction(() => /11 verified · 0 in 0 rooms/.test(document.getElementById("status").textContent));
assert.match(await o.textContent("#gender-warn"), /Gender not confirmed for 1: Test Walk In \(Female\)/);
o.once("dialog", (d) => { assert.match(d.message(), /not confirmed/); d.accept(); });
await o.click("#make");
await o.waitForFunction(() => /11 verified · 11 in 6 rooms · 0 without a room/.test(document.getElementById("status").textContent));
assert.equal(await o.locator(".who.unsure").count(), 1, "unconfirmed gender is marked in the list");
const text = await o.textContent("main");
assert.match(text, /Women: 4 rooms/);
assert.match(text, /Men: 2 rooms/);
assert.ok(!/Man K/.test(text), "unverified person not paired");
assert.match(text, /Test Walk In.*gender not confirmed/);
// rooms never mix genders (DB check), and every room has 1–2 people
const rows = await o.$$eval(".room", (rs) => rs.map((r) => [...r.querySelectorAll(".who")].map((b) => b.firstChild.textContent)));
for (const r of rows) assert.ok(r.length === 1 || r.length === 2);
for (const r of rows) assert.ok(r.every((n) => /Woman|Walk In/.test(n)) || r.every((n) => /Man /.test(n)), JSON.stringify(r));

// swap two women in different rooms
const women = o.locator("#women .room");
const firstA = await women.nth(0).locator(".who").first().evaluate((b) => b.firstChild.textContent);
const secondA = await women.nth(1).locator(".who").first().evaluate((b) => b.firstChild.textContent);
await women.nth(0).locator(".who").first().click();
await o.waitForSelector("#picked:not(.hidden)");
await women.nth(1).locator(".who").first().click();
await o.waitForSelector("#picked.hidden", { state: "attached" });
await o.waitForFunction(([a, b]) => {
  const rs = [...document.querySelectorAll("#women .room")].map((r) => r.textContent);
  return rs[0].includes(b) && !rs[0].includes(a) && rs[1].includes(a);
}, [firstA, secondA]);
// a woman can't be swapped with a man (page refuses before calling the database)
await women.nth(0).locator(".who").first().click();
o.once("dialog", (d) => { assert.match(d.message(), /Women share with women/); d.accept(); });
await o.locator("#men .who").first().click();
await o.click("#cancel");

// verify Man K now: he appears "without a room" and can be given his own room
const k = (await call("/rest/v1/registrations?select=id&full_name=eq.Test Man K", { key: SERVICE })).data[0].id;
const orgTok = (await call("/auth/v1/token?grant_type=password", { method: "POST", body: { email: "organiser@example.test", password: PW } })).data.access_token;
await call("/rest/v1/rpc/set_verified", { method: "POST", token: orgTok, body: { registration_id: k, value: true } });
await o.reload();
await o.waitForFunction(() => /12 verified · 11 in 6 rooms · 1 without a room/.test(document.getElementById("status").textContent));
await o.getByText("Men without a room (1)").waitFor();
await o.locator("#men .unpaired .who").click();
await o.click("#alone");
await o.waitForFunction(() => /12 verified · 12 in 7 rooms · 0 without a room/.test(document.getElementById("status").textContent));

// someone un-verified leaves their room
await call("/rest/v1/rpc/set_verified", { method: "POST", token: orgTok, body: { registration_id: k, value: false } });
await o.reload();
await o.waitForFunction(() => /11 verified · 11 in 6 rooms/.test(document.getElementById("status").textContent));

// room location (2026-12-16): typed on Room pairs, saved on leaving the box, kept after reload
const room0 = o.locator("#women .room").nth(0);
const names0 = await room0.locator(".who").evaluateAll((bs) => bs.map((b) => b.firstChild.textContent));
await room0.locator("input.place").fill("Room 214, Block B");
await room0.locator("input.place").press("Enter");
await o.waitForFunction(() => /11 verified/.test(document.getElementById("status").textContent));
await o.reload();
await o.waitForFunction(() => document.querySelector("#women .room input.place")?.value === "Room 214, Block B");

// pass page: nothing before check-in; roommate + location after (phone size)
const me = (await call(`/rest/v1/registrations?select=id,pass_token&full_name=eq.${encodeURIComponent(names0[0])}`, { key: SERVICE })).data[0];
const pp = await newPage();
const wsFrames = [];
pp.on("websocket", (ws) => ws.on("framereceived", (f) => wsFrames.push(String(f.payload))));
await pp.addInitScript(() => { window.__buzz = []; navigator.vibrate = (p) => { window.__buzz.push(p); return true; }; });
await pp.goto(`${BASE}/pass?t=${me.pass_token}`);
await pp.waitForSelector("#pass:not(.hidden)");
assert.match(await pp.textContent("#room"), /after check-in/);
assert.ok(!(await pp.textContent("#room")).includes("Room 214"));
await pp.screenshot({ path: path.join(OUT, "pass-before.png"), fullPage: true });
await pp.evaluate(() => { window.__sameLoad = true; });

// Save QR, not checked in: a sheet shows the image to press and hold; its QR reads back as this pass.
await pp.addScriptTag({ url: "/vendor/jsqr-1.4.0.js" });
async function readSaved() {
  await pp.waitForSelector("#save:not([disabled])");
  await pp.click("#save");
  await pp.waitForFunction(() => document.getElementById("save-sheet").open && document.getElementById("save-img").complete
    && document.getElementById("save-img").naturalWidth > 0);
  const r = await pp.evaluate(() => {
    const img = document.getElementById("save-img");
    const c = document.createElement("canvas"); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const ctx = c.getContext("2d"); ctx.drawImage(img, 0, 0);
    return { src: img.src.slice(0, 22), w: c.width, h: c.height, text: window.jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height)?.data };
  });
  return r;
}
let saved = await readSaved();
assert.equal(saved.src, "data:image/png;base64,");
assert.equal(saved.text, `YSA26:${me.pass_token}`);
assert.deepEqual([saved.w, saved.h], [1080, 1600], "not checked in: no room rows");
await pp.screenshot({ path: path.join(OUT, "pass-save-sheet.png") });
await pp.click("#save-close");

// Check in at the desk: the open pass updates by itself (no reload) and at once (database broadcast, D-043):
// within 2 s, while the fallback check runs only every 10 s once the instant line is connected.
await pp.waitForTimeout(1500); // let the page connect its instant line
const t0 = Date.now();
await call("/rest/v1/rpc/check_in", { method: "POST", token: orgTok, body: { registration_id: me.id } });
await pp.waitForFunction(() => /Checked in/.test(document.getElementById("state").textContent) && /Room 214/.test(document.getElementById("room").textContent), null, { timeout: 2000 });
console.log(`pass showed check-in after ${Date.now() - t0} ms`);
assert.ok(wsFrames.some((f) => f.includes(`pass:${me.pass_token}`) && f.includes("check-in") && /"checked_in": ?true/.test(f)),
  "the database broadcast reached the pass page: " + JSON.stringify(wsFrames.slice(-6)));
assert.deepEqual(await pp.evaluate(() => window.__buzz), [150], "buzzes once, like the desk");
assert.equal(await pp.evaluate(() => window.__sameLoad === true), true, "updated without a reload");
const roomText = await pp.textContent("#room");
if (names0.length === 2) assert.match(roomText, new RegExp(`Roommate\\s*${names0[1]}`), roomText);
else assert.match(roomText, /the room is yours/);
assert.ok(roomText.indexOf("Roommate") < roomText.indexOf("Room 214"), "roommate first, then room");
assert.equal(await pp.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "no sideways scroll on a phone");
await pp.screenshot({ path: path.join(OUT, "pass-room.png"), fullPage: true });

// Save QR after check-in: the image now has the room rows (taller) and still the same QR.
saved = await readSaved();
assert.equal(saved.text, `YSA26:${me.pass_token}`);
assert.deepEqual([saved.w, saved.h], [1080, 1920], "checked in: roommate + room rows");
await pp.evaluate(() => {
  const a = document.createElement("a"); a.id = "dl"; a.href = document.getElementById("save-img").src; a.download = "x.png"; document.body.append(a);
});
const [dl] = await Promise.all([pp.waitForEvent("download"), pp.evaluate(() => document.getElementById("dl").click())]);
await dl.saveAs(path.join(OUT, "pass-image.png"));
await pp.click("#save-close");

await o.screenshot({ path: path.join(OUT, "rooms.png"), fullPage: true });
await o.setViewportSize({ width: 390, height: 844 });
assert.equal(await o.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, "rooms: no sideways scroll on a phone");
await o.screenshot({ path: path.join(OUT, "rooms-phone.png"), fullPage: true });
await o.setViewportSize({ width: 900, height: 1100 });
await o.emulateMedia({ media: "print" });
await o.pdf({ path: path.join(OUT, "rooms.pdf"), format: "A4" });
await o.screenshot({ path: path.join(OUT, "rooms-print.png"), fullPage: true });

// volunteers can't open either page's data
const v = await newPage();
await signIn(v, "volunteer@example.test");
const volTok = (await call("/auth/v1/token?grant_type=password", { method: "POST", body: { email: "volunteer@example.test", password: PW } })).data.access_token;
assert.equal((await call("/rest/v1/room_members?select=*", { token: volTok })).data.length, 0);
assert.equal((await call("/rest/v1/rpc/set_verified", { method: "POST", token: volTok, body: { registration_id: k, value: true } })).status, 403);

// volunteers see the room pairs and locations, read only
await v.goto(`${BASE}/rooms`);
await v.waitForFunction(() => document.querySelector("#women .room .place-text"));
assert.equal(await v.locator("#make").isVisible(), false);
assert.equal(await v.locator("#print").isVisible(), false);
assert.equal(await v.locator("input.place").count(), 0);
assert.equal(await v.locator("#women .room").first().locator(".place-text").textContent(), "Room 214, Block B");
assert.equal(await v.locator("button.who").count(), 0, "no clickable people");
await v.screenshot({ path: path.join(OUT, "rooms-volunteer.png"), fullPage: true });
assert.ok(await v.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "no sideways scroll");

// volunteers update phone + emergency contact and confirm gender at the check-in card
await v.goto(`${BASE}/checkin`);
await v.fill("#q", "Test Walk In");
await v.click("#results button.result");
await v.waitForFunction(() => /Female · not confirmed yet/.test(document.getElementById("gender").textContent));
await v.click("#contact");
await v.fill("#contact-form input[name=phone]", "71000999");
await v.fill("#contact-form input[name=emergency_name]", "Test Parent");
await v.fill("#contact-form input[name=emergency_phone]", "72000999");
await v.fill("#contact-form input[name=relationship]", "Mother");
await v.check("#contact-form input[name=gender_confirmed]");
await v.screenshot({ path: path.join(OUT, "checkin-contact-form.png"), fullPage: true });
await v.click("#contact-form button[type=submit]");
await v.waitForFunction(() => /Details saved/.test(document.getElementById("action-msg").textContent));
assert.match(await v.textContent("#gender"), /Female · confirmed/);
const walk = (await call("/rest/v1/registrations?select=phone,emergency_name,emergency_phone,relationship,gender,gender_confirmed,email&full_name=eq.Test Walk In", { key: SERVICE })).data[0];
assert.deepEqual([walk.phone, walk.emergency_name, walk.emergency_phone, walk.relationship, walk.gender, walk.gender_confirmed],
  ["71000999", "Test Parent", "72000999", "Mother", "Female", true]);

console.log("screenshots in", OUT);
console.log("problems:", problems.length ? problems : "none");
await browser.close(); server.close();
