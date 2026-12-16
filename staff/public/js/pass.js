// Participant pass: /pass?t=<pass token>. No sign-in. The database function get_pass returns only
// name, registration number, ward/stake and checked-in for exactly this token (migration 20261213181341),
// and, only once this person is checked in, their roommate and room location (migration 20261216190929).
import { db } from "./supabase.js";
import { tagName, tidyName, el } from "./text.js";
import { qrSvg } from "./qr.js";
import { PASS_PREFIX, isPassToken } from "./scan-text.js";
import { buildPassImage } from "./pass-image.js";

const $ = (id) => document.getElementById(id);

function fail(message) {
  $("status").textContent = message;
  $("status").classList.add("error");
}

const token = (new URLSearchParams(location.search).get("t") ?? "").trim().toLowerCase();
const unitOf = (ward, stake) => [tidyName(ward), tidyName(stake)].filter(Boolean).join(" · ");

// An icon from the sprite inside pass.html.
function icon(name) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "i");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(NS, "use");
  use.setAttribute("href", `#i-${name}`);
  svg.append(use);
  return svg;
}

// Live updates (user, 2026-12-16). Instant: the database broadcasts to the topic "pass:<token>" when this
// person is checked in (migration 20261216210000); the page then reloads its data at once and buzzes.
// Fallback: the page also checks by itself, every 4 s until check-in (10 s while the instant line is
// connected), then every 60 s (room location may be typed later). Only while the page is on screen.
const FAST = 4000, LISTENING = 10000, SLOW = 60000;
let listening = false; // instant line connected
let last = "";      // last data drawn, to redraw only on a change
let imageUrl = "";  // data: URL of the current pass image (press-and-hold to save)
let names = null;
let timer = null;
let lastChecked = false;

function schedule(ms) {
  clearTimeout(timer);
  if (document.visibilityState !== "visible") return;
  timer = setTimeout(async () => { await refresh(); schedule(); }, ms ?? (lastChecked ? SLOW : listening ? LISTENING : FAST));
}

async function refresh(first = false) {
  const { data, error } = await db.rpc("get_pass", { token });
  if (error) {
    if (first) fail("Couldn't load your pass. Check your internet and try again.");
    return false; // later: keep showing what we have
  }
  if (!data?.length) {
    if (first) fail("Pass not found. Open the link again from your email, or ask at the desk.");
    return false;
  }
  const p = data[0];
  const key = JSON.stringify(p);
  if (key === last) return true;
  last = key;
  const justCheckedIn = !first && p.checked_in && !lastChecked;
  lastChecked = p.checked_in;
  draw(p);
  if (justCheckedIn) celebrate();
  return true;
}

function draw(p) {
  names ??= tagName(p.full_name, p.preferred_name);
  const unit = unitOf(p.branch_ward, p.stake);
  $("first").textContent = names.first;
  $("last").textContent = names.last;
  $("unit").textContent = unit;
  $("number").textContent = p.registration_number ?? "";
  $("state").replaceChildren(...(p.checked_in ? [icon("check"), document.createTextNode(" Checked in")] : [document.createTextNode("Not checked in yet")]));
  $("state").classList.toggle("done", p.checked_in);
  showRoom(p);
  makeImage({
    first: names.first, last: names.last, unit, number: p.registration_number ?? "", qrText: PASS_PREFIX + token,
    checkedIn: p.checked_in, hasRoom: !!p.has_room, place: p.room_place,
    roommate: p.roommate_name ? { name: tidyName(p.roommate_name), unit: unitOf(p.roommate_ward, p.roommate_stake) } : null,
  });
}

// Roommate, then room (user, 2026-12-16). The database sends them only after check-in.
function row(iconName, label, value, sub) {
  const r = el("div", "item");
  const text = el("div", "item-text");
  text.append(el("span", "label", label), el("strong", "", value));
  if (sub) text.append(el("span", "sub", sub));
  r.append(icon(iconName), text);
  return r;
}

function showRoom(p) {
  const box = $("room");
  box.replaceChildren();
  if (!p.checked_in) {
    box.append(el("p", "muted small", "Your roommate and room show here after check-in."));
    return;
  }
  if (!p.has_room) {
    box.append(row("door", "Room", "Not assigned yet", "Ask at the desk."));
    return;
  }
  box.append(p.roommate_name
    ? row("user", "Roommate", tidyName(p.roommate_name), unitOf(p.roommate_ward, p.roommate_stake))
    : row("user", "Roommate", "None, the room is yours"));
  box.append(p.room_place
    ? row("door", "Room", p.room_place)
    : row("door", "Room", "To be added", "Check back later."));
}

// Save QR: the image always matches what the page shows now (rebuilt on every change).
const logo = new Image();
logo.src = "img/logo-400.png";
let building = Promise.resolve();
function makeImage(info) {
  building = building.then(async () => {
    await logo.decode().catch(() => {});
    const blob = await buildPassImage({ ...info, logo }).catch(() => null);
    if (!blob) return;
    imageUrl = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(blob); });
    $("save").disabled = false;
    if ($("save-sheet").open) $("save-img").src = imageUrl;
  });
}
$("save").addEventListener("click", () => {
  if (!imageUrl) return;
  $("save-img").src = imageUrl;
  $("save-sheet").showModal();
});
$("save-close").addEventListener("click", () => $("save-sheet").close());

// The moment of check-in on the participant's phone: same buzz as the desk, and a green pulse.
// Phones only buzz where the browser allows it: Android after the person has touched the page once;
// iPhone browsers do not support vibration at all (MDN: Navigator.vibrate).
function celebrate() {
  try { navigator.vibrate?.(150); } catch { /* not supported */ }
  const st = $("state");
  st.classList.remove("pulse"); void st.offsetWidth; st.classList.add("pulse");
  document.body.classList.add("flash");
  setTimeout(() => document.body.classList.remove("flash"), 1200);
}

function listen() {
  db.channel(`pass:${token}`)
    .on("broadcast", { event: "check-in" }, () => refresh())
    .subscribe((status) => {
      listening = status === "SUBSCRIBED";
      if (listening) refresh(); // catch anything that happened while connecting
    });
}

// Start.
if (!isPassToken(token)) {
  fail("This pass link is incomplete. Open it again from your email, or ask at the desk.");
} else {
  const ok = await refresh(true);
  if (ok) {
    $("qr").append(qrSvg(PASS_PREFIX + token, { margin: 2 }));
    $("status").remove();
    $("pass").classList.remove("hidden");
    schedule();
    listen();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { refresh(); schedule(); } });
  }
}
