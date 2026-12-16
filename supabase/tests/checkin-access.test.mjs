// Access tests for migration 20261213181341 (staff, pass tokens, check-in).
// Runs against the LOCAL Supabase stack only, with fake data. Never point it at the live project.
//   pnpm exec supabase start   (or: pnpm exec supabase db reset)
//   pnpm test:db
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const status = JSON.parse(execSync("pnpm exec supabase status -o json", { encoding: "utf8" }));
const API = status.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) throw new Error("Local stack only: " + API);
const ANON = status.ANON_KEY;
const SERVICE = status.SERVICE_ROLE_KEY;
const PASSWORD = "test-password-123";

async function call(path, { key = ANON, token, method = "GET", body, prefer = "return=representation" } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: {
      apikey: key,
      Authorization: `Bearer ${token ?? key}`,
      "Content-Type": "application/json",
      Prefer: prefer,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}
const rpc = (fn, body, token) => call(`/rest/v1/rpc/${fn}`, { method: "POST", body, token });
const asService = (path, opts = {}) => call(path, { ...opts, key: SERVICE });

async function makeUser(email) {
  await asService("/auth/v1/admin/users", {
    method: "POST",
    body: { email, password: PASSWORD, email_confirm: true },
  });
  const r = await call("/auth/v1/token?grant_type=password", {
    method: "POST",
    body: { email, password: PASSWORD },
  });
  assert.equal(r.status, 200, `sign in ${email}`);
  return r.data;
}

const tok = {};
let regs;

before(async () => {
  execSync("pnpm exec supabase db reset", { stdio: "ignore" });
  const org = await makeUser("organiser@example.test");
  const vol = await makeUser("volunteer@example.test");
  const out = await makeUser("outsider@example.test");
  tok.org = org.access_token;
  tok.vol = vol.access_token;
  tok.out = out.access_token;
  // Bootstrap the first organiser directly (as on the live project, by an approved one-off SQL).
  const ins = await asService("/rest/v1/staff", {
    method: "POST",
    body: { user_id: org.user.id, role: "organiser" },
  });
  assert.equal(ins.status, 201, JSON.stringify(ins.data));
  // Fake participants. Public registration is closed (migration 20261214120000): added as service role.
  for (const [i, name] of ["Test Kagiso Molefe", "Test Neo Dube", "Test Lesedi Phiri"].entries()) {
    const r = await call("/rest/v1/registrations", {
      key: SERVICE,
      method: "POST",
      body: {
        full_name: name, registration_number: `YSA-2026-00000${i}`, phone: `+267 71 000 00${i}`,
        dob: "2000-01-01", email: `p${i}@example.test`, payment_reference: "FAKE",
        branch_ward: "Test Ward", stake: "Test Stake", allergy: "None", diet: "None",
      },
      prefer: "return=minimal",
    });
    assert.equal(r.status, 201, JSON.stringify(r.data));
  }
  // Only verified attendees can be checked in (migration 20261214192654): these three are verified.
  const v = await asService("/rest/v1/registrations?full_name=like.Test*", { method: "PATCH", body: { verified: true }, prefer: "return=minimal" });
  assert.equal(v.status, 204, JSON.stringify(v.data));
  const all = await asService("/rest/v1/registrations?select=*&order=registration_number");
  regs = all.data;
});

test("registration is closed: visitors and signed-in accounts cannot register or upload", async () => {
  const body = { full_name: "Test Late Person", registration_number: "YSA-2026-999999" };
  const anon = await call("/rest/v1/registrations", { method: "POST", body, prefer: "return=minimal" });
  assert.equal(anon.status, 401, JSON.stringify(anon.data));
  assert.match(anon.data.message, /Registration for the YSA Conference 2026 is closed/);
  const org = await call("/rest/v1/registrations", { method: "POST", body, token: tok.org, prefer: "return=minimal" });
  assert.equal(org.status, 403);
  for (const bucket of ["profile-photos", "payment-proofs", "bishop-endorsements"]) {
    const up = await fetch(`${API}/storage/v1/object/${bucket}/test/late.png`, {
      method: "POST", headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, "Content-Type": "image/png" },
      body: new Uint8Array([137, 80, 78, 71]),
    });
    assert.ok(up.status >= 400, `${bucket} upload refused (${up.status})`);
  }
  const count = await asService("/rest/v1/registrations?select=id");
  assert.equal(count.data.length, 3, "nothing was added");
});

test("pass tokens exist and are distinct", () => {
  assert.equal(regs.length, 3);
  for (const r of regs) assert.match(r.pass_token, /^[0-9a-f]{32}$/);
  assert.equal(new Set(regs.map((r) => r.pass_token)).size, 3, "tokens are distinct");
});

test("anon cannot read registrations or staff", async () => {
  const r = await call("/rest/v1/registrations?select=*");
  assert.deepEqual(r.data, []);
  const s = await call("/rest/v1/staff?select=*");
  assert.equal(s.status, 401, "anon has no privilege on staff at all");
});

test("signed-in account that is not staff sees nothing and can do nothing", async () => {
  const r = await call("/rest/v1/registrations?select=*", { token: tok.out });
  assert.deepEqual(r.data, []);
  assert.equal((await rpc("staff_find", { q: "Test" }, tok.out)).status, 403);
  assert.equal((await rpc("check_in", { registration_id: regs[0].id }, tok.out)).status, 403);
  assert.equal((await rpc("checkin_counts", {}, tok.out)).status, 403);
  assert.equal(
    (await rpc("set_staff_role", { user_email: "outsider@example.test", new_role: "organiser" }, tok.out)).status,
    403,
  );
});

test("organiser can add a volunteer; volunteer cannot change roles", async () => {
  const r = await rpc("set_staff_role", { user_email: "volunteer@example.test", new_role: "volunteer" }, tok.org);
  assert.equal(r.status, 204, JSON.stringify(r.data));
  const v = await rpc("set_staff_role", { user_email: "outsider@example.test", new_role: "volunteer" }, tok.vol);
  assert.equal(v.status, 403);
  const bad = await rpc("set_staff_role", { user_email: "volunteer@example.test", new_role: "boss" }, tok.org);
  assert.equal(bad.status, 400, "role must be organiser or volunteer");
  const self = await rpc("set_staff_role", { user_email: "organiser@example.test", new_role: null }, tok.org);
  assert.equal(self.status, 403, "cannot remove own role");
});

test("volunteer cannot read the registrations table directly", async () => {
  const r = await call("/rest/v1/registrations?select=*", { token: tok.vol });
  assert.deepEqual(r.data, []);
});

test("volunteer finds participants with check-in fields only", async () => {
  const byName = await rpc("staff_find", { q: "neo" }, tok.vol);
  assert.equal(byName.status, 200);
  assert.equal(byName.data.length, 1);
  const card = byName.data[0];
  for (const hidden of ["dob", "email", "payment_reference", "payment_status", "pass_token"]) {
    assert.ok(!(hidden in card), `card must not contain ${hidden}`);
  }
  assert.equal(card.allergy, "None");
  const byNumber = await rpc("staff_find", { q: "ysa-2026-000002" }, tok.vol);
  assert.equal(byNumber.data[0].full_name, "Test Lesedi Phiri");
  const byToken = await rpc("staff_find", { q: regs[0].pass_token }, tok.vol);
  assert.equal(byToken.data[0].id, regs[0].id);
  const byPhone = await rpc("staff_find", { q: "71 000 001" }, tok.vol);
  assert.equal(byPhone.data.length, 1);
  const tooShort = await rpc("staff_find", { q: "Te" }, tok.vol);
  assert.deepEqual(tooShort.data, []);
});

test("check-in happens once and keeps the first time", async () => {
  const first = await rpc("check_in", { registration_id: regs[0].id }, tok.vol);
  assert.equal(first.status, 200, JSON.stringify(first.data));
  assert.equal(first.data[0].already_checked_in, false);
  assert.equal(first.data[0].card.checked_in, true);
  const t1 = first.data[0].card.checked_in_at;
  const again = await rpc("check_in", { registration_id: regs[0].id }, tok.vol);
  assert.equal(again.data[0].already_checked_in, true);
  assert.equal(again.data[0].card.checked_in_at, t1);
  const counts = await rpc("checkin_counts", {}, tok.vol);
  assert.deepEqual(counts.data, { checked_in: 1, total: 3 });
});

test("only organisers can undo a check-in", async () => {
  assert.equal((await rpc("undo_check_in", { registration_id: regs[0].id }, tok.vol)).status, 403);
  assert.equal((await rpc("undo_check_in", { registration_id: regs[0].id }, tok.org)).status, 204);
  const counts = await rpc("checkin_counts", {}, tok.org);
  assert.equal(counts.data.checked_in, 0);
});

test("volunteer cannot update registrations directly", async () => {
  const r = await call(`/rest/v1/registrations?id=eq.${regs[1].id}`, {
    method: "PATCH", token: tok.vol, body: { full_name: "Changed" },
  });
  assert.deepEqual(r.data, []);
  const check = await asService(`/rest/v1/registrations?id=eq.${regs[1].id}&select=full_name`);
  assert.equal(check.data[0].full_name, "Test Neo Dube");
});

test("organiser reads the full table (admin page, tags)", async () => {
  const r = await call("/rest/v1/registrations?select=full_name,registration_number,pass_token", { token: tok.org });
  assert.equal(r.data.length, 3);
});

test("pass page: anon gets exactly one pass by token, nothing by guessing", async () => {
  const ok = await rpc("get_pass", { token: regs[2].pass_token });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.length, 1);
  assert.deepEqual(Object.keys(ok.data[0]).sort(),
    ["branch_ward", "checked_in", "full_name", "has_room", "preferred_name", "registration_number",
     "room_place", "roommate_name", "roommate_stake", "roommate_ward", "stake"]);
  assert.deepEqual((await rpc("get_pass", { token: "0".repeat(32) })).data, []);
  assert.deepEqual((await rpc("get_pass", { token: "%" })).data, []);
  assert.deepEqual((await rpc("get_pass", { token: regs[2].registration_number })).data, []);
});

test("removed volunteer loses access", async () => {
  await rpc("set_staff_role", { user_email: "volunteer@example.test", new_role: null }, tok.org);
  assert.equal((await rpc("staff_find", { q: "Test" }, tok.vol)).status, 403);
});
