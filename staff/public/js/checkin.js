// Check-in desk (volunteers and organisers). Every rule is enforced by the database functions
// staff_find / check_in / checkin_counts / undo_check_in / checkin_duplicates; this page only
// decides what to show. Participant text goes in with textContent only.
import { db } from "./supabase.js";
import { requireRole } from "./auth.js";
import { tagName, tidyName, el } from "./text.js";
import { parseScan } from "./scan-text.js";
import { startScanner, loadJsQR, hasBarcodeDetector } from "./camera.js";
import { setLabel, busy, pageReady } from "./ui.js";
import { signPhoto } from "./photos.js";

const $ = (id) => document.getElementById(id);
const staff = await requireRole("organiser", "volunteer");
const isOrganiser = staff.role === "organiser";
// A photo the browser can't show (e.g. iPhone HEIC in Chrome) is hidden instead of a broken image.
$("photo").addEventListener("error", () => $("photo").classList.add("hidden"));

// ---- Duplicate check (optional) ----------------------------------------------------------------
// checkin_duplicates exists only if the duplicate-guard migration is applied (not on live, D-022).
// The first card finds out whether it exists; later cards skip the call when it doesn't: on slow
// wifi each missing call cost a round trip and delayed scan check-ins (stress test 2026-12-14).
let dupGuard = null; // null = not known yet, then true/false

// ---- Counter ----------------------------------------------------------------------------------
async function refreshCount() {
  const { data, error } = await db.rpc("checkin_counts");
  if (!error && data) $("counter").textContent = `${data.checked_in} / ${data.total} checked in`;
}
refreshCount();
setInterval(refreshCount, 30_000);

// ---- Helpers ----------------------------------------------------------------------------------
function when(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString()
    ? time : `${d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })} ${time}`;
}
const unitText = (c) => [tidyName(c.branch_ward), tidyName(c.stake)].filter(Boolean).join(" · ");
const orDash = (s) => (String(s ?? "").trim() || "—");
function setMsg(id, text, kind = "") {
  $(id).textContent = text;
  $(id).className = `small ${kind}`;
}

// ---- Search (as you type) ---------------------------------------------------------------------
let searchSeq = 0;
function showResults(data) {
  setMsg("results-msg", data.length === 20 ? "First 20 matches: type more to narrow down." : `${data.length} found`, "muted");
  $("results").replaceChildren(...data.map((c) => {
    const b = el("button", "result secondary");
    b.type = "button";
    b.append(el("strong", "", tidyName(c.full_name)), el("span", "muted", ` ${c.registration_number ?? ""}`),
      el("span", "unit", unitText(c)));
    if (c.checked_in) b.append(el("span", "badge", "checked in"));
    else if (!c.verified) b.append(el("span", "badge not-verified", "not verified"));
    b.addEventListener("click", () => open(c, { fromScan: false }));
    const li = el("li");
    li.append(b);
    return li;
  }));
}
async function find(term) {
  const seq = ++searchSeq;
  setMsg("results-msg", "Searching…", "muted");
  const { data, error } = await db.rpc("staff_find", { q: term });
  if (seq !== searchSeq) return; // a newer search started while this one was running
  if (error) { setMsg("results-msg", `Search failed: ${error.message}`, "error"); return; }
  if (!data.length) {
    $("results").replaceChildren();
    setMsg("results-msg", "No registration found. Try part of the name or the phone number.", "error");
    return;
  }
  showResults(data);
}
let typingTimer = 0;
$("q").addEventListener("input", () => {
  clearTimeout(typingTimer);
  const term = $("q").value.trim();
  if (term.length < 3) { searchSeq++; $("results").replaceChildren(); setMsg("results-msg", ""); return; }
  typingTimer = setTimeout(() => find(term), 300);
});
$("search").addEventListener("submit", (e) => { e.preventDefault(); $("q").blur(); });
pageReady();

// ---- Camera: stays in scan mode until "Stop camera" ------------------------------------------
let stopCamera = null;
let scanMode = false;      // the desk is scanning: after each person, the camera comes back
let lookingUp = false;     // a scanned code is being looked up
let ignore = { code: "", until: 0 }; // don't re-read the person who was just done

function cameraOff() {
  stopCamera?.();
  stopCamera = null;
  $("video").classList.add("hidden");
  $("stop").classList.add("hidden");
  $("scan").classList.remove("hidden");
}
async function onCode(text) {
  if (lookingUp) return;
  const code = parseScan(text);
  if (!code) { setMsg("scan-msg", "That QR code is not a YSA pass. Search by name instead.", "error"); return; }
  if (code.value === ignore.code && Date.now() < ignore.until) return;
  lookingUp = true;
  setMsg("scan-msg", "Looking up…", "muted");
  const { data, error } = await db.rpc("staff_find", { q: code.value });
  lookingUp = false;
  if (error) { setMsg("scan-msg", `Lookup failed: ${error.message}`, "error"); return; }
  if (data.length !== 1) {
    ignore = { code: code.value, until: Date.now() + 5000 };
    setMsg("scan-msg", "No registration found for this code. Search by name instead.", "error");
    return;
  }
  ignore = { code: code.value, until: Date.now() + 10000 };
  setMsg("scan-msg", "");
  open(data[0], { fromScan: true });
}
async function startScan() {
  scanMode = true;
  setMsg("scan-msg", "Starting camera…", "muted");
  $("video").classList.remove("hidden");
  try {
    stopCamera = await startScanner($("video"), onCode);
    $("scan").classList.add("hidden");
    $("stop").classList.remove("hidden");
    setMsg("scan-msg", "Point the camera at the QR code on the participant's phone.", "muted");
  } catch (err) {
    scanMode = false;
    cameraOff();
    setMsg("scan-msg", err?.name === "NotAllowedError"
      ? "Camera permission was refused. Allow the camera for this site, or search by name."
      : `Camera not available (${err?.message ?? err}). Search by name instead.`, "error");
  }
}
$("scan").addEventListener("click", startScan);
$("stop").addEventListener("click", () => { scanMode = false; cameraOff(); setMsg("scan-msg", ""); });

// Room (D-038): location typed by organisers on Room pairs, and the roommate. Tell the person at the desk.
function roomText(card) {
  if (card.has_room === undefined || card.has_room === null) return "—"; // database not updated yet
  if (!card.has_room) return "No room yet: ask an organiser";
  const where = card.room_place || "Location not added yet";
  const who = card.roommate_name ? `shares with ${tidyName(card.roommate_name)}` : "on their own";
  return `${where} · ${who}`;
}

// Gender as recorded, and whether it was confirmed with the person (D-028).
function genderText(card) {
  if (card.gender === undefined) return "—"; // database not updated yet
  if (!card.gender) return "Not recorded: ask an organiser";
  return card.gender_confirmed ? `${card.gender} · confirmed` : `${card.gender} · not confirmed yet`;
}

// ---- Update details (volunteers, D-044) -------------------------------------------------------
// Phone, emergency contact, and confirming the recorded gender. The database (update_contact) refuses
// anything else; organisers use Edit details instead.
const CONTACT = ["phone", "emergency_name", "emergency_phone", "relationship"];
const cform = $("contact-form");
function closeContact() { cform.classList.add("hidden"); $("contact-msg").textContent = ""; }
$("contact").addEventListener("click", () => {
  if (!current) return;
  for (const f of CONTACT) cform.elements[f].value = current[f] ?? "";
  const g = current.gender;
  $("confirm-row").classList.toggle("hidden", !g || current.gender_confirmed === true);
  $("confirm-none").classList.toggle("hidden", !!g);
  $("confirm-text").textContent = g ? `${g}: confirmed with them` : "";
  cform.elements.gender_confirmed.checked = false;
  cform.classList.remove("hidden");
  cform.elements.phone.focus();
});
$("contact-cancel").addEventListener("click", closeContact);
let savingContact = false;
cform.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!current || savingContact) return;
  const changes = {};
  for (const f of CONTACT) {
    const v = cform.elements[f].value.trim() || null;
    if (v !== (current[f] ?? null)) changes[f] = v;
  }
  if (cform.elements.gender_confirmed.checked) changes.gender_confirmed = true;
  if (!Object.keys(changes).length) { closeContact(); return; }
  savingContact = true;
  $("contact-msg").textContent = "Saving…";
  $("contact-msg").className = "small muted";
  const { data, error } = await db.rpc("update_contact", { registration_id: current.id, changes });
  savingContact = false;
  if (error) { $("contact-msg").textContent = `Not saved: ${error.message}`; $("contact-msg").className = "small error"; return; }
  await open(data, { fromScan: false });
  setMsg("action-msg", "Details saved.", "ok");
});

// ---- Person card ------------------------------------------------------------------------------
let current = null;
let duplicates = [];

// fromScan: a QR identifies exactly one person, so they are checked in without a tap, unless
// they look like a duplicate. From a search list, staff still tap "Check in" (a wrong tap on a
// similar name can't be undone by a volunteer).
async function open(card, { fromScan }) {
  current = card;
  duplicates = [];
  cameraOff();
  const { first, last } = tagName(card.full_name, card.preferred_name);
  $("name").textContent = `${first} ${last}`.trim();
  $("full").textContent = tidyName(card.full_name);
  $("unit").textContent = unitText(card);
  $("number").textContent = card.registration_number ?? "";
  $("phone").textContent = orDash(card.phone);
  $("room").textContent = roomText(card);
  $("gender").textContent = genderText(card);
  $("allergy").textContent = orDash(card.allergy);
  $("diet").textContent = orDash(card.diet);
  $("emergency").textContent = [card.emergency_name, card.relationship && `(${card.relationship})`, card.emergency_phone]
    .filter((s) => String(s ?? "").trim()).join(" ") || "—";
  setMsg("action-msg", fromScan && !card.checked_in && card.verified ? "Checking in…" : "", "muted");
  $("photo").classList.add("hidden");
  $("photo").removeAttribute("src");
  $("dup").classList.add("hidden");
  // Added by organisers or gender not confirmed: details are captured at the desk (organisers edit).
  $("details-note").classList.toggle("hidden", !card.needs_details);
  $("details-note").textContent = isOrganiser
    ? "Details to capture: confirm their gender, and take a phone number and emergency contact (Edit details)."
    : "Details to capture: confirm their gender, and take a phone number and emergency contact (Update details).";
  $("edit").classList.toggle("hidden", !isOrganiser);
  $("contact").classList.toggle("hidden", isOrganiser);
  closeContact();
  $("edit").href = `person?id=${encodeURIComponent(card.id)}&back=checkin`;
  $("find").classList.add("hidden");
  $("person").classList.remove("hidden");
  setLabel($("next"), scanMode ? "Scan next person" : "Next person");
  render({ waiting: fromScan });
  window.scrollTo(0, 0);

  const id = card.id;
  // The photo loads on its own; it never holds up the check-in. Small copy if there is one (D-031).
  if (card.profile_photo_path) {
    signPhoto(card.profile_photo_path, 300).then((url) => {
      if (current?.id !== id || !url) return;
      $("photo").src = url;
      $("photo").classList.remove("hidden");
    });
  }
  // If the duplicate-guard migration is not applied, the function does not exist: no warning, no wait.
  const dups = dupGuard === false ? { data: [] } : await db.rpc("checkin_duplicates", { registration_id: id });
  if (dupGuard === null) dupGuard = !dups.error || dups.status !== 404;
  if (current?.id !== id) return; // moved on to someone else meanwhile
  duplicates = dups.error ? [] : dups.data;
  render();
  if (!fromScan) return;
  if (card.checked_in) {
    setMsg("action-msg", `Already checked in ${when(card.checked_in_at)}. Is this their own pass?`, "error");
    navigator.vibrate?.([80, 80, 80]);
  } else if (!card.verified) {
    setMsg("action-msg", notVerifiedText(), "error");
    navigator.vibrate?.([80, 80, 80]);
  } else if (duplicates.length) {
    setMsg("action-msg", "Not checked in: possible duplicate (see below).", "error");
    navigator.vibrate?.([80, 80, 80]);
  } else {
    checkIn();
  }
}

// Only verified attendees can be checked in (user, 2026-12-14). Organisers can verify on the spot.
const notVerifiedText = () => isOrganiser
  ? "Not on the verified list. If they are confirmed, tap \"Verify and check in\"."
  : "Not on the verified list: do not check in. Call an organiser.";

function render({ waiting = false } = {}) {
  const c = current;
  const st = $("state");
  const blocked = !c.checked_in && !c.verified;
  st.textContent = c.checked_in ? `Checked in ${when(c.checked_in_at)}` : blocked ? "Not verified" : "Not checked in yet";
  st.className = `state ${c.checked_in ? "done" : blocked ? "stop" : ""}`;

  const dupBlocks = duplicates.length > 0 && !c.checked_in;
  $("dup").classList.toggle("hidden", duplicates.length === 0);
  $("dup-text").textContent = isOrganiser
    ? " Check which record is right before checking in."
    : " Do not check in: call an organiser.";
  $("dup-list").replaceChildren(...duplicates.map((d) => el("li", "",
    `${d.registration_number ?? "?"} · ${tidyName(d.full_name)} · ${orDash(d.phone)}${d.checked_in ? ` · checked in ${when(d.checked_in_at)}` : ""}`)));

  const btn = $("checkin");
  btn.classList.toggle("hidden", waiting || c.checked_in || blocked || (dupBlocks && !isOrganiser));
  setLabel(btn, dupBlocks ? "Check in anyway" : "Check in");
  $("verify").classList.toggle("hidden", waiting || !blocked || !isOrganiser);
  btn.disabled = false;
  $("undo").classList.toggle("hidden", !(isOrganiser && c.checked_in));
}

let checkingIn = false;
async function checkIn() {
  if (checkingIn) return;
  checkingIn = true;
  try { await doCheckIn(); } finally { checkingIn = false; }
}
async function doCheckIn() {
  const btn = $("checkin");
  btn.disabled = true;
  setMsg("action-msg", "Checking in…", "muted");
  const id = current.id;
  const { data, error } = await db.rpc("check_in", { registration_id: id });
  if (current?.id !== id) return;
  if (error) {
    render();
    setMsg("action-msg", error.hint === "possible_duplicate"
      ? "Possible duplicate: an organiser must check this person in."
      : error.hint === "not_verified" ? notVerifiedText()
      : `Check-in failed: ${error.message}. Try again.`, "error");
    return;
  }
  const { card, already_checked_in } = data[0];
  current = { ...current, ...card };
  render();
  if (already_checked_in) {
    setMsg("action-msg", `Already checked in earlier (${when(card.checked_in_at)}). Nothing changed.`, "error");
  } else {
    setMsg("action-msg", "✓ Checked in. Hand over the name tag.", "ok big");
    navigator.vibrate?.(150);
  }
  refreshCount();
}
$("checkin").addEventListener("click", checkIn);

$("verify").addEventListener("click", () => busy($("verify"), async () => {
  if (!confirm(`Add ${tidyName(current.full_name)} to the verified list and check them in?`)) return;
  const id = current.id;
  const { error } = await db.rpc("set_verified", { registration_id: id, value: true });
  if (current?.id !== id) return;
  if (error) { setMsg("action-msg", `Could not verify: ${error.message}`, "error"); return; }
  current = { ...current, verified: true };
  await checkIn();
}));

$("undo").addEventListener("click", () => busy($("undo"), async () => {
  if (!confirm(`Undo the check-in for ${tidyName(current.full_name)}?`)) return;
  const id = current.id;
  setMsg("action-msg", "Undoing…", "muted");
  const { error } = await db.rpc("undo_check_in", { registration_id: id });
  if (current?.id !== id) return;
  if (error) { setMsg("action-msg", `Undo failed: ${error.message}`, "error"); return; }
  current = { ...current, checked_in: false, checked_in_at: null };
  render();
  setMsg("action-msg", "Check-in undone.", "muted");
  refreshCount();
}));

$("next").addEventListener("click", () => {
  current = null;
  $("person").classList.add("hidden");
  $("find").classList.remove("hidden");
  $("results").replaceChildren();
  setMsg("results-msg", "");
  $("q").value = "";
  if (scanMode) startScan();
});

// Phones without a built-in QR reader (iPhone) fetch the fallback decoder now, while nobody waits,
// so the first scan starts at once. (Network error: the scan button tries again.)
if (!hasBarcodeDetector()) setTimeout(() => loadJsQR().catch(() => {}), 500);
