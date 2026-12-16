// Tests for migration 20261216190929 (room location + roommate on the pass, only after check-in).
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

const tok = {}, id = {}, pass = {};
const roomOf = async (who) => (await asService(`/rest/v1/room_members?registration_id=eq.${id[who]}&select=room_no`)).data[0]?.room_no;
const passOf = async (who) => (await rpc("get_pass", { token: pass[who] })).data[0];

before(async () => {
  execSync("pnpm exec supabase db reset", { stdio: "ignore" });
  const org = await makeUser("organiser@example.test");
  const vol = await makeUser("volunteer@example.test");
  tok.org = org.access_token; tok.vol = vol.access_token;
  await asService("/rest/v1/staff", { method: "POST", body: { user_id: org.user.id, role: "organiser" } });
  await asService("/rest/v1/staff", { method: "POST", body: { user_id: vol.user.id, role: "volunteer" } });
  for (const [i, [short, gender]] of [["w1", "Female"], ["w2", "Female"], ["w3", "Female"], ["w4", "Female"]].entries()) {
    const r = await asService("/rest/v1/registrations", { method: "POST", body: {
      full_name: `test ${short} person`, registration_number: `YSA-2026-20000${i}`, gender, dob: "2000-01-01",
      email: `${short}@example.test`, branch_ward: `Ward ${short}`, stake: "Test Stake" } });
    assert.equal(r.status, 201, JSON.stringify(r.data));
    id[short] = r.data[0].id; pass[short] = r.data[0].pass_token;
    await rpc("set_verified", { registration_id: id[short], value: true }, tok.org);
  }
  const s = await rpc("save_room_pairs", { rooms: [[id.w1, id.w2], [id.w3]] }, tok.org);
  assert.equal(s.status, 200, JSON.stringify(s.data));
});

test("room locations: organisers only, room must exist, empty clears", async () => {
  const no = await roomOf("w1");
  assert.equal((await rpc("set_room_place", { room: no, place: "Room 1" })).status, 401);
  assert.equal((await rpc("set_room_place", { room: no, place: "Room 1" }, tok.vol)).status, 403);
  assert.equal((await call("/rest/v1/room_places?select=*", { token: tok.vol })).data.length, 0);
  assert.equal((await rpc("set_room_place", { room: 999, place: "Room 1" }, tok.org)).status, 400);
  assert.equal((await rpc("set_room_place", { room: no, place: "x".repeat(81) }, tok.org)).status, 400);
  assert.equal((await rpc("set_room_place", { room: no, place: "  Room   214,  Block B " }, tok.org)).status, 204);
  const r = await call("/rest/v1/room_places?select=room_no,place", { token: tok.org });
  assert.deepEqual(r.data, [{ room_no: no, place: "Room 214, Block B" }]);
  await rpc("set_room_place", { room: no, place: "" }, tok.org);
  assert.equal((await call("/rest/v1/room_places?select=*", { token: tok.org })).data.length, 0);
  await rpc("set_room_place", { room: no, place: "Room 214, Block B" }, tok.org);
});

test("pass shows nothing about the room before check-in", async () => {
  const p = await passOf("w1");
  assert.equal(p.checked_in, false);
  for (const k of ["has_room", "room_place", "roommate_name", "roommate_ward", "roommate_stake"]) assert.equal(p[k], null, k);
});

test("after check-in: roommate name + ward/stake and room place; roommate need not be checked in", async () => {
  assert.equal((await rpc("check_in", { registration_id: id.w1 }, tok.vol)).status, 200);
  const p = await passOf("w1");
  assert.equal(p.has_room, true);
  assert.equal(p.room_place, "Room 214, Block B");
  assert.equal(p.roommate_name, "test w2 person");
  assert.equal(p.roommate_ward, "Ward w2");
  assert.equal(p.roommate_stake, "Test Stake");
  // The roommate, not checked in, still sees nothing.
  assert.equal((await passOf("w2")).roommate_name, null);
});

test("alone, no room, and no place yet", async () => {
  await rpc("check_in", { registration_id: id.w3 }, tok.vol);
  assert.equal((await rpc("check_in", { registration_id: id.w4 }, tok.vol)).status, 200);
  const alone = await passOf("w3");
  assert.equal(alone.has_room, true);
  assert.equal(alone.roommate_name, null);
  assert.equal(alone.room_place, null);
  const none = await passOf("w4");
  assert.equal(none.checked_in, true);
  assert.equal(none.has_room, false);
});

test("a swap keeps the place with the room; emptied rooms lose their place; Start again clears all", async () => {
  const no = await roomOf("w1");
  await rpc("swap_room_members", { a: id.w2, b: id.w3 }, tok.org);
  assert.equal((await passOf("w1")).roommate_name, "test w3 person");
  assert.equal((await passOf("w1")).room_place, "Room 214, Block B");
  // Both leave room `no` → its place goes, and a new room reusing the number starts empty.
  await rpc("move_to_room", { person: id.w1, to_room: null }, tok.org);
  await rpc("move_to_room", { person: id.w3, to_room: await roomOf("w2") }, tok.org);
  assert.equal((await asService(`/rest/v1/room_members?room_no=eq.${no}`)).data.length, 0, "room is empty");
  assert.equal((await call(`/rest/v1/room_places?room_no=eq.${no}`, { token: tok.org })).data.length, 0, "place dropped");
  await rpc("set_room_place", { room: await roomOf("w1"), place: "Room 5" }, tok.org);
  await rpc("save_room_pairs", { rooms: [[id.w1, id.w2]] }, tok.org);
  assert.equal((await call("/rest/v1/room_places?select=*", { token: tok.org })).data.length, 0);
});

test("unverified person leaves the room; the pass then says no room", async () => {
  await rpc("set_room_place", { room: await roomOf("w1"), place: "Room 9" }, tok.org);
  await rpc("set_verified", { registration_id: id.w2, value: false }, tok.org);
  const p = await passOf("w1");
  assert.equal(p.roommate_name, null);
  assert.equal(p.room_place, "Room 9");
});

test("check-in card (volunteers too): room location + roommate, from search and from check-in", async () => {
  await rpc("save_room_pairs", { rooms: [[id.w1, id.w3], [id.w4]] }, tok.org);
  const card = async (who) => (await rpc("staff_find", { q: `test ${who} person` }, tok.vol)).data.find((c) => c.id === id[who]);
  let c = await card("w1");
  assert.equal(c.has_room, true);
  assert.equal(c.room_place, null);
  assert.equal(c.roommate_name, "test w3 person");
  await rpc("set_room_place", { room: await roomOf("w1"), place: "Room 7" }, tok.org);
  assert.equal((await card("w3")).room_place, "Room 7");
  c = await card("w4");
  assert.equal(c.has_room, true);
  assert.equal(c.roommate_name, null);
  assert.equal((await card("w2")).has_room, false); // unverified, no room
  await rpc("undo_check_in", { registration_id: id.w4 }, tok.org);
  const r = await rpc("check_in", { registration_id: id.w4 }, tok.vol);
  assert.equal(r.status, 200);
  const back = Array.isArray(r.data) ? r.data[0].card : r.data.card;
  assert.equal(back.has_room, true);
  // volunteers still cannot read the room tables directly
  assert.equal((await call("/rest/v1/room_places?select=*", { token: tok.vol })).data.length, 0);
  assert.equal((await call("/rest/v1/room_members?select=*", { token: tok.vol })).data.length, 0);
});
