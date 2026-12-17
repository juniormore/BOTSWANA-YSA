// Tests for migration 20261217034017 (volunteers: read-only room list, contact details, confirm gender).
// LOCAL Supabase stack only, fake data only (CLAUDE.md §5).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const status = JSON.parse(execSync("pnpm exec supabase status -o json", { encoding: "utf8" }));
const API = status.API_URL;
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(API)) throw new Error("Local stack only: " + API);
const ANON = status.ANON_KEY;
const SERVICE = status.SERVICE_ROLE_KEY;
const PASSWORD = "test-password-123";

async function call(path, { key = ANON, token, method = "GET", body } = {}) {
  const res = await fetch(API + path, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${token ?? key}`, "Content-Type": "application/json", Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}
const rpc = (fn, body, token) => call(`/rest/v1/rpc/${fn}`, { method: "POST", body, token });
const asService = (path, opts = {}) => call(path, { ...opts, key: SERVICE });
async function makeUser(email) {
  await asService("/auth/v1/admin/users", { method: "POST", body: { email, password: PASSWORD, email_confirm: true } });
  return (await call("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password: PASSWORD } })).data;
}


const tok = {}, id = {};
before(async () => {
  execSync("pnpm exec supabase db reset", { stdio: "ignore" });
  const org = await makeUser("organiser@example.test");
  const vol = await makeUser("volunteer@example.test");
  const out = await makeUser("outsider@example.test"); // signed in, not staff
  tok.org = org.access_token; tok.vol = vol.access_token; tok.out = out.access_token;
  await asService("/rest/v1/staff", { method: "POST", body: { user_id: org.user.id, role: "organiser" } });
  await asService("/rest/v1/staff", { method: "POST", body: { user_id: vol.user.id, role: "volunteer" } });
  const people = [["w1", "Female", true], ["w2", "Female", false], ["x1", null, false], ["u1", "Male", true]];
  for (const [i, [short, gender, confirmed]] of people.entries()) {
    const r = await asService("/rest/v1/registrations", { method: "POST", body: {
      full_name: `test ${short} person`, registration_number: `YSA-2026-30000${i}`, gender, gender_confirmed: confirmed,
      dob: "2000-01-01", email: `${short}@example.test`, phone: "+267 70 000 00" + i, branch_ward: "Ward T", stake: "Stake T" } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    id[short] = r.data[0].id;
    if (short !== "u1") await rpc("set_verified", { registration_id: id[short], value: true }, tok.org);
  }
  await rpc("save_room_pairs", { rooms: [[id.w1, id.w2]] }, tok.org);
  await rpc("set_room_place", { room: 1, place: "Room 5" }, tok.org);
});

test("room_list: staff only; verified people with room + place; no birth dates, phones or emails", async () => {
  assert.equal((await rpc("room_list", {})).status, 401);
  assert.equal((await rpc("room_list", {}, tok.out)).status, 403);
  const r = await rpc("room_list", {}, tok.vol);
  assert.equal(r.status, 200);
  assert.equal(r.data.length, 3, "verified only");
  const w1 = r.data.find((p) => p.registration_id === id.w1);
  assert.equal(w1.place, "Room 5");
  assert.equal(w1.room_no, r.data.find((p) => p.registration_id === id.w2).room_no);
  assert.equal(r.data.find((p) => p.registration_id === id.x1).room_no, null);
  assert.deepEqual(Object.keys(w1).sort(), ["branch_ward", "full_name", "gender", "gender_confirmed", "place",
    "preferred_name", "registration_id", "registration_number", "room_no", "stake"]);
  // the room tables themselves stay organiser-only
  assert.equal((await call("/rest/v1/room_members?select=*", { token: tok.vol })).data.length, 0);
  assert.equal((await call("/rest/v1/room_places?select=*", { token: tok.vol })).data.length, 0);
  // and volunteers still can't change rooms
  assert.equal((await rpc("set_room_place", { room: 1, place: "X" }, tok.vol)).status, 403);
  assert.equal((await rpc("move_to_room", { person: id.w2, to_room: null }, tok.vol)).status, 403);
});

test("update_contact: volunteers change phone + emergency contact; card comes back updated", async () => {
  const r = await rpc("update_contact", { registration_id: id.w2, changes: {
    phone: " +267 71 111 111 ", emergency_name: "Test Parent", emergency_phone: "+267 72 222 222", relationship: "Mother" } }, tok.vol);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.phone, "+267 71 111 111");
  assert.equal(r.data.emergency_name, "Test Parent");
  assert.equal(r.data.has_room, true, "still in their room");
  const row = (await asService(`/rest/v1/registrations?id=eq.${id.w2}&select=phone,relationship,email`)).data[0];
  assert.deepEqual(row, { phone: "+267 71 111 111", relationship: "Mother", email: "w2@example.test" });
});

test("update_contact: refuses email, gender, names and others; outsiders refused", async () => {
  for (const changes of [{ email: "new@example.test" }, { gender: "Male" }, { full_name: "X" }, { allergy: "nuts" },
                         { stake: "X" }, { phone: "1", email: "y@example.test" }]) {
    const r = await rpc("update_contact", { registration_id: id.w2, changes }, tok.vol);
    assert.equal(r.status, 403, JSON.stringify(changes));
  }
  assert.equal((await rpc("update_contact", { registration_id: id.w2, changes: { phone: "1" } }, tok.out)).status, 403);
  assert.equal((await rpc("update_contact", { registration_id: id.w2, changes: { phone: "1" } })).status, 401);
  const row = (await asService(`/rest/v1/registrations?id=eq.${id.w2}&select=phone,email,gender`)).data[0];
  assert.deepEqual(row, { phone: "+267 71 111 111", email: "w2@example.test", gender: "Female" }, "nothing changed");
});

test("confirm gender: only to true, only with a gender on record; room pair kept", async () => {
  assert.equal((await rpc("update_contact", { registration_id: id.w2, changes: { gender_confirmed: false } }, tok.vol)).status, 403);
  assert.equal((await rpc("update_contact", { registration_id: id.x1, changes: { gender_confirmed: true } }, tok.vol)).status, 400);
  const r = await rpc("update_contact", { registration_id: id.w2, changes: { gender_confirmed: true } }, tok.vol);
  assert.equal(r.status, 200);
  assert.equal(r.data.gender_confirmed, true);
  assert.equal(r.data.gender, "Female");
  assert.equal(r.data.has_room, true);
  assert.equal(r.data.roommate_name, "test w1 person");
});

test("check-in card shows gender + confirmation", async () => {
  const c = (await rpc("staff_find", { q: "test x1 person" }, tok.vol)).data.find((x) => x.id === id.x1);
  assert.equal(c.gender, null);
  assert.equal(c.gender_confirmed, false);
  assert.equal(c.needs_details, true);
});
