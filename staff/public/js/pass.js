// Participant pass: /pass?t=<pass token>. No sign-in. The database function get_pass returns only
// name, registration number, ward/stake and checked-in for exactly this token (migration 20261213181341),
// and, only once this person is checked in, their roommate and room location (migration 20261216120000).
import { db } from "./supabase.js";
import { tagName, tidyName, el } from "./text.js";
import { qrSvg } from "./qr.js";
import { PASS_PREFIX, isPassToken } from "./scan-text.js";

const $ = (id) => document.getElementById(id);

function fail(message) {
  $("status").textContent = message;
  $("status").classList.add("error");
}

const token = (new URLSearchParams(location.search).get("t") ?? "").trim().toLowerCase();
if (!isPassToken(token)) {
  fail("This pass link is not complete. Open the link from your email again, or ask at the registration desk.");
} else {
  const { data, error } = await db.rpc("get_pass", { token });
  if (error) {
    fail("Could not load your pass right now. Check your internet connection and try again.");
  } else if (!data?.length) {
    fail("We could not find this pass. Open the link from your email again, or ask at the registration desk.");
  } else {
    const p = data[0];
    const { first, last } = tagName(p.full_name, p.preferred_name);
    $("first").textContent = first;
    $("last").textContent = last;
    $("full").textContent = tidyName(p.full_name);
    $("unit").textContent = [tidyName(p.branch_ward), tidyName(p.stake)].filter(Boolean).join(" · ");
    $("number").textContent = p.registration_number ?? "";
    $("qr").append(qrSvg(PASS_PREFIX + token, { margin: 2 }));
    $("state").textContent = p.checked_in ? "Checked in. Welcome!" : "Not checked in yet";
    $("state").classList.toggle("done", p.checked_in);
    showRoom(p);
    $("status").remove();
    $("pass").classList.remove("hidden");
  }
}

// Room (user, 2026-12-16): the database sends room details only after check-in.
function showRoom(p) {
  const box = $("room");
  const unit = (ward, stake) => [tidyName(ward), tidyName(stake)].filter(Boolean).join(" · ");
  box.append(el("h2", "", "Your room"));
  if (!p.checked_in) {
    box.append(el("p", "muted", "Your room and roommate show here after you check in. Open this link again once you have checked in."));
  } else if (!p.has_room) {
    box.append(el("p", "muted", "No room yet. Ask at the registration desk."));
  } else {
    box.append(el("p", "place", p.room_place ? p.room_place : "Room location not added yet. Check this page again later."));
    if (p.roommate_name) {
      const mate = el("p", "mate");
      mate.append(document.createTextNode("You share with "), el("strong", "", tidyName(p.roommate_name)));
      box.append(mate);
      const u = unit(p.roommate_ward, p.roommate_stake);
      if (u) box.append(el("p", "muted small", u));
    } else {
      box.append(el("p", "mate", "You have this room to yourself."));
    }
  }
}
