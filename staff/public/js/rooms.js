// Room pairs (organisers, Q-018 / D-026; volunteers read-only, D-044 via room_list()). Reads verified registrations and room_members (RLS: organisers);
// every change goes through database functions (save_room_pairs, swap_room_members, move_to_room), which
// check role, gender and verified status again. Participant text goes in with textContent only.
import { db } from "./supabase.js";
import { requireRole } from "./auth.js";
import { tidyName, el } from "./text.js";
import { unitOf, BLANK } from "./units.js";
import { makePairs, ageOn, genderKey } from "./pairing.js";
import { setLabel } from "./ui.js";

const $ = (id) => document.getElementById(id);
const staff = await requireRole("organiser", "volunteer");
const readOnly = staff.role !== "organiser";
document.documentElement.classList.toggle("read-only", readOnly);

let people = new Map(); // id -> person
let roomOf = new Map(); // id -> room_no
let placeOf = new Map(); // room_no -> where the room is (typed by organisers; shown on the pass after check-in)
let picked = null;      // id of the selected person

function setStatus(text, kind = "") { $("status").textContent = text; $("status").className = `small ${kind}`; }

async function load() {
  if (readOnly) return loadReadOnly();
  const [reg, rooms, places] = await Promise.all([
    db.from("registrations")
      .select("id, full_name, preferred_name, registration_number, gender, gender_confirmed, branch_ward, stake, dob")
      .eq("verified", true).order("full_name").range(0, 1999),
    db.from("room_members").select("registration_id, room_no").range(0, 1999),
    db.from("room_places").select("room_no, place").range(0, 1999),
  ]);
  const err = reg.error ?? rooms.error ?? places.error;
  if (err) { setStatus(`Could not load: ${err.message}`, "error"); return; }
  people = new Map(reg.data.map((p) => [p.id, p]));
  placeOf = new Map(places.data.map((r) => [r.room_no, r.place]));
  roomOf = new Map(rooms.data.filter((m) => people.has(m.registration_id)).map((m) => [m.registration_id, m.room_no]));
  render();
}

// Volunteers: one function gives verified people, their room and its location (no birth dates or phones).
async function loadReadOnly() {
  const { data, error } = await db.rpc("room_list");
  if (error) { setStatus(`Could not load: ${error.message}`, "error"); return; }
  people = new Map(data.map((p) => [p.registration_id, { ...p, id: p.registration_id }]));
  roomOf = new Map(data.filter((p) => p.room_no !== null).map((p) => [p.registration_id, p.room_no]));
  placeOf = new Map(data.filter((p) => p.place).map((p) => [p.room_no, p.place]));
  render();
}

const label = (p) => {
  const unit = unitOf(p.stake);
  const age = ageOn(p.dob);
  return [tidyName(p.branch_ward), unit === BLANK ? "" : unit, age === null ? "" : `${age}`].filter(Boolean).join(" · ");
};

function personButton(p) {
  const b = el(readOnly ? "div" : "button", `who${picked === p.id ? " sel" : ""}`);
  if (!readOnly) b.type = "button";
  b.append(document.createTextNode(tidyName(p.full_name)), el("small", "", label(p)));
  if (!p.gender_confirmed) { b.classList.add("unsure"); b.append(el("small", "flag", "gender not confirmed")); }
  if (!readOnly) b.addEventListener("click", () => tap(p.id));
  return b;
}

// Where the room is: typed on screen, saved when the box is left; printed as text (blank line if empty).
function placeBox(no) {
  const box = el("span", "write");
  const saved = placeOf.get(no) ?? "";
  if (readOnly) { box.append(el("span", "place-text", saved || "Location not added yet")); return box; }
  const input = el("input", "place screen-only");
  input.type = "text";
  input.maxLength = 80;
  input.value = saved;
  input.placeholder = "Room location";
  input.setAttribute("aria-label", "Where this room is, e.g. Room 214, Block B");
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  input.addEventListener("change", () => change(() => db.rpc("set_room_place", { room: no, place: input.value })));
  box.append(input, el("span", "print-only", saved || "Room ______"));
  return box;
}

function render() {
  const rooms = new Map(); // room_no -> [person]
  for (const [id, no] of roomOf) { if (!rooms.has(no)) rooms.set(no, []); rooms.get(no).push(people.get(id)); }
  const unpaired = [...people.values()].filter((p) => !roomOf.has(p.id));
  const total = people.size;

  $("make").classList.toggle("hidden", readOnly);
  setLabel($("make"), roomOf.size ? "Start again (new random pairs)" : "Make pairs");
  $("print").classList.toggle("hidden", readOnly || !roomOf.size);
  setStatus(total === 0 ? "No verified attendees yet: tick people on the Verified attendees page first."
    : `${total} verified · ${roomOf.size} in ${rooms.size} rooms · ${unpaired.length} without a room`);

  for (const [g, id, title, prefix] of [["F", "women", "Women", "W"], ["M", "men", "Men", "M"]]) {
    const mine = [...rooms.entries()].filter(([, ms]) => genderKey(ms[0].gender) === g).sort((a, b) => a[0] - b[0]);
    const loose = unpaired.filter((p) => genderKey(p.gender) === g);
    const sec = $(id);
    sec.replaceChildren();
    if (!mine.length && !loose.length) continue;
    sec.append(el("h2", "", `${title}: ${mine.length} rooms`));
    const ul = el("ul", "rooms");
    mine.forEach(([no, ms], i) => {
      const li = el("li", "room");
      li.append(el("span", "no", `${prefix}${i + 1}`), placeBox(no));
      ms.sort((a, b) => a.full_name.localeCompare(b.full_name)).forEach((p) => li.append(personButton(p)));
      if (ms.length === 1) {
        const alone = el("span", "alone", "Alone");
        const p = people.get(picked);
        if (!readOnly && p && genderKey(p.gender) === g && roomOf.get(picked) !== no) {
          const mv = el("button", "", "Move here");
          mv.type = "button";
          mv.addEventListener("click", () => change(() => db.rpc("move_to_room", { person: picked, to_room: no })));
          alone.append(mv);
        }
        li.append(alone);
      }
      ul.append(li);
    });
    sec.append(ul);
    if (loose.length) {
      const box = el("div", "screen-only");
      box.append(el("h2", "", `${title} without a room (${loose.length})`),
        el("p", "muted small", readOnly ? "No room yet: an organiser places them."
        : "Verified after the pairs were made. Tap a name, then \"Move here\" on a room with one person, or \"Own room\"."));
      const list = el("ul", "unpaired");
      loose.forEach((p) => { const li = el("li"); li.append(personButton(p)); list.append(li); });
      box.append(list);
      sec.append(box);
    }
  }
  const unknown = unpaired.filter((p) => genderKey(p.gender) === "?");
  $("unknown").replaceChildren();
  if (unknown.length) {
    $("unknown").append(el("h2", "", "No gender recorded"),
      el("p", "muted small", "These people can't be paired automatically. Check with them, then fix the registration."));
    unknown.forEach((p) => $("unknown").append(el("p", "", `${tidyName(p.full_name)} (${p.registration_number ?? "?"})`)));
  }

  // User, 2026-12-14: point out anyone whose gender is not confirmed, also while allocating rooms.
  const unsure = [...people.values()].filter((x) => !x.gender_confirmed || genderKey(x.gender) === "?");
  $("gender-warn").classList.toggle("hidden", !unsure.length);
  $("gender-warn").replaceChildren();
  if (unsure.length) {
    $("gender-warn").append(el("strong", "", `Gender not confirmed for ${unsure.length}: `),
      document.createTextNode(unsure.map((x) => `${tidyName(x.full_name)} (${x.gender ?? "not known"})`).join(", ")),
      el("span", "", readOnly ? ". Confirm it with them at the check-in desk (Update details); they are marked below."
        : ". Confirm with them (Verified attendees → Edit details) before rooms are final; they are marked below."));
  }

  const p = people.get(picked);
  $("picked").classList.toggle("hidden", !p);
  if (p) $("picked-text").textContent = `Selected: ${tidyName(p.full_name)}. Tap someone to swap them, "Move here" on a room with one person, or "Own room".`;
}

// One change at a time: taps while a swap/move is saving are ignored (slow wifi, stress test 2026-12-14).
let saving = false;
async function change(call) {
  if (saving) return;
  saving = true;
  document.body.classList.add("saving");
  setStatus("Saving…", "muted");
  try {
    const { error } = await call();
    picked = null;
    if (error) alert(`Could not change: ${error.message}`);
    await load();
  } finally {
    saving = false;
    document.body.classList.remove("saving");
  }
}

function tap(id) {
  if (saving) return;
  if (!picked || picked === id) { picked = picked === id ? null : id; render(); return; }
  const a = people.get(picked), b = people.get(id);
  if (genderKey(a.gender) !== genderKey(b.gender)) { alert("Women share with women, men with men."); return; }
  if (roomOf.has(picked) && roomOf.has(id)) {
    if (roomOf.get(picked) === roomOf.get(id)) { picked = id; render(); return; }
    change(() => db.rpc("swap_room_members", { a: picked, b: id }));
  } else if (roomOf.has(id)) {
    change(() => db.rpc("move_to_room", { person: picked, to_room: roomOf.get(id) }));
  } else {
    picked = id; render();
  }
}

$("cancel").addEventListener("click", () => { picked = null; render(); });
$("alone").addEventListener("click", () => change(() => db.rpc("move_to_room", { person: picked, to_room: null })));
$("print").addEventListener("click", () => { picked = null; render(); window.print(); });
$("make").addEventListener("click", async () => {
  if (roomOf.size && !confirm("Make completely new pairs? Every change made by hand, and every room location typed in, will be lost.")) return;
  const unsure = [...people.values()].filter((x) => !x.gender_confirmed);
  if (unsure.length && !confirm(`${unsure.length} people's gender is not confirmed yet (listed at the top). Pair them anyway with the gender on record?`)) return;
  const { rooms, unknownGender } = makePairs([...people.values()]);
  $("make").disabled = true;
  const { error } = await db.rpc("save_room_pairs", { rooms: rooms.map((r) => r.map((p) => p.id)) });
  $("make").disabled = false;
  if (error) { setStatus(`Could not save pairs: ${error.message}`, "error"); return; }
  if (unknownGender.length) alert(`${unknownGender.length} people have no gender recorded and were not paired.`);
  load();
});

load();
