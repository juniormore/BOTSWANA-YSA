// Participant pass: /pass?t=<pass token>. No sign-in. The database function get_pass returns only
// name, registration number, ward/stake and checked-in for exactly this token (migration 20261213181341),
// and, only once this person is checked in, their roommate and room location (migration 20261216190929).
import { db } from "./supabase.js";
import { tagName, tidyName, el } from "./text.js";
import { qrSvg } from "./qr.js";
import { PASS_PREFIX, isPassToken } from "./scan-text.js";
import { buildPassImage, savePassImage } from "./pass-image.js";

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

if (!isPassToken(token)) {
  fail("This pass link is incomplete. Open it again from your email, or ask at the desk.");
} else {
  const { data, error } = await db.rpc("get_pass", { token });
  if (error) {
    fail("Couldn't load your pass. Check your internet and try again.");
  } else if (!data?.length) {
    fail("Pass not found. Open the link again from your email, or ask at the desk.");
  } else {
    const p = data[0];
    const { first, last } = tagName(p.full_name, p.preferred_name);
    const unit = unitOf(p.branch_ward, p.stake);
    $("first").textContent = first;
    $("last").textContent = last;
    $("unit").textContent = unit;
    $("number").textContent = p.registration_number ?? "";
    $("qr").append(qrSvg(PASS_PREFIX + token, { margin: 2 }));
    $("state").replaceChildren(...(p.checked_in ? [icon("check"), document.createTextNode(" Checked in")] : [document.createTextNode("Not checked in yet")]));
    $("state").classList.toggle("done", p.checked_in);
    showRoom(p);
    prepareSave({ first, last, full: tidyName(p.full_name), unit, number: p.registration_number ?? "", qrText: PASS_PREFIX + token });
    $("status").remove();
    $("pass").classList.remove("hidden");
  }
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

// Save QR (user, 2026-12-16): offline copy for check-in. Built in advance so the tap shares at once.
// Uses the large logo (the header shows the small emblem).
async function prepareSave(info) {
  const btn = $("save");
  let blob = null;
  try {
    const logo = new Image();
    logo.src = "img/logo-400.png";
    await logo.decode().catch(() => {});
    blob = await buildPassImage({ ...info, logo });
  } catch { /* no button */ }
  if (!blob) { btn.remove(); $("save-msg").remove(); return; }
  btn.disabled = false;
  const name = `YSA-pass-${(info.number || "pass").replace(/[^A-Za-z0-9-]/g, "")}.png`;
  btn.addEventListener("click", async () => {
    const how = await savePassImage(blob, name);
    $("save-msg").textContent = how === "cancelled" ? "" : "Saved. It works offline at check-in.";
  });
}
