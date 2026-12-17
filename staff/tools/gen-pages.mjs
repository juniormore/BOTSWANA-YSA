// Generates the staff pages' HTML with one shared shell (top bar, sidebar, icons) (D-029).
// Edit the page here, then run: node staff/tools/gen-pages.mjs  (overwrites staff/public/*.html except pass.html).
// pass.html is written by hand. Keep element IDs: the page scripts and browser tests use them.
import fs from "node:fs";
const OUT = new URL("../public/", import.meta.url).pathname;
const ic = (n, cls = "i") => `<svg class="${cls}" aria-hidden="true"><use href="img/icons.svg#i-${n}"/></svg>`;
const NAV = [
  ["./", "home", "Home", null],
  ["checkin", "scan", "Check-in desk", null],
  ["verify", "verify", "Verified attendees", "organiser"],
  ["tags", "tags", "Name tags", "organiser"],
  ["rooms", "rooms", "Room pairs", null],
  ["emails", "mail", "Pass emails", "organiser"],
  ["staff", "staff", "Staff accounts", "organiser"],
  ["account", "key", "My password", null],
];
// Every module a page script imports, directly or not, so the browser fetches them all at once
// instead of one import level per round trip (modulepreload, see MDN "rel=modulepreload").
const deps = (file, seen = new Set()) => {
  const src = fs.readFileSync(OUT + file, "utf8");
  for (const [, rel] of src.matchAll(/^import[^"]*"(\.{1,2}\/[^"]+)";/gm)) {
    const f = new URL(rel, "file:///" + file).pathname.slice(1);
    if (!seen.has(f)) { seen.add(f); deps(f, seen); }
  }
  return [...seen];
};
const head = (title, css, js, vendor = []) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="robots" content="noindex">
  <meta name="theme-color" content="#0f2b46">
  <title>${title}</title>
  <link rel="preload" href="fonts/bricolage-grotesque-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="css/base.css">
${css.map((c) => `  <link rel="stylesheet" href="css/${c}.css">`).join("\n")}
  <script src="js/role.js"></script>
  <script src="vendor/supabase-js-2.120.0.umd.js" defer></script>
${vendor.map((v) => `  <script src="vendor/${v}" defer></script>\n`).join("")}  <script src="config.js" defer></script>
  <script type="module" src="js/${js}.js"></script>
${deps(`js/${js}.js`).map((f) => `  <link rel="modulepreload" href="${f}">\n`).join("")}</head>`;
const shell = ({ current, title, back = "./", backLabel = "Home", extra = "", backId = "" }) => `
  <header class="topbar">
    <a class="back" href="${back}"${backId ? ` id="${backId}"` : ""} aria-label="Back to ${backLabel}">${ic(current === "./" ? "home" : "back")}</a>
    <p class="title">${title}</p>${extra ? `\n    <div class="extra">${extra}</div>` : ""}
    <button class="me" id="me" type="button" aria-label="Account" aria-expanded="false" aria-controls="me-menu"><span data-me-initial></span></button>
    <div id="me-menu" class="menu-pop hidden">
      <p data-me-email></p>
      <a href="account">${ic("key")} My password</a>
      <button type="button" data-signout>${ic("logout")} Sign out</button>
    </div>
  </header>
  <aside class="side">
    <a class="brand" href="./"><img src="img/logo-emblem-128.png" width="128" height="96" alt=""><div><strong>YSA 2026</strong><span>Staff desk, Palapye, 17–21 Dec</span></div></a>
    <nav aria-label="Pages">
${NAV.map(([href, icon, label, role]) => `      <a href="${href}"${role ? ` data-role-only="${role}"` : ""}${href === current ? ' aria-current="page"' : ""}>${ic(icon)} ${label}</a>`).join("\n")}
    </nav>
    <div class="foot"><span data-me-email></span><button type="button" class="small" data-signout>${ic("logout")} Sign out</button></div>
  </aside>`;
const page = ({ file, title, css = [], vendor = [], js = file, current = file, mainClass = "", main, ...s }) => {
  fs.writeFileSync(OUT + file + ".html", `${head(`${title} · YSA 2026 staff`, css, js, vendor)}
<body>
<div class="shell">${shell({ current, title, ...s })}
  <main class="content${mainClass ? " " + mainClass : ""}">
${main.trim().split("\n").map((l) => "    " + l).join("\n")}
  </main>
</div>
</body>
</html>
`);
};
export { page, ic, NAV, head, shell };

// ------------------------------------------------------------------ pages
page({ file: "checkin", title: "Check-in", css: ["checkin"],
  extra: `<span id="counter" class="counter" aria-live="polite"></span>`, main: `
<section id="find" class="desk">
  <button id="scan" class="scan" type="button">${ic("scan", "i i-lg")} Scan a pass</button>
  <button id="stop" class="secondary hidden" type="button">${ic("x")} Stop camera</button>
  <video id="video" class="hidden" muted playsinline></video>
  <p id="scan-msg" class="small" role="status"></p>
  <form id="search" class="search">
    <input id="q" type="search" placeholder="Or type a name, phone or YSA number" aria-label="Search" autocomplete="off" enterkeyhint="search">
  </form>
  <p id="results-msg" class="muted small" role="status"></p>
  <ul id="results" class="results"></ul>
</section>

<section id="person" class="card person hidden" aria-live="polite">
  <div class="head">
    <img id="photo" class="photo hidden" alt="Profile photo">
    <div class="who-block">
      <h1 id="name"></h1>
      <p id="full" class="muted"></p>
      <p id="unit"></p>
      <p class="small ids">Registration <strong id="number"></strong><span class="sep"></span>Phone <span id="phone"></span></p>
    </div>
  </div>
  <p id="state" class="state"></p>
  <p id="action-msg" class="small" role="alert"></p>
  <p id="details-note" class="note hidden"></p>
  <div id="dup" class="warn hidden">
    <strong>Possible duplicate registration.</strong>
    <span id="dup-text"></span>
    <ul id="dup-list"></ul>
  </div>
  <dl class="facts">
    <div><dt>Room</dt><dd id="room"></dd></div>
    <div><dt>Gender</dt><dd id="gender"></dd></div>
    <div><dt>Allergies</dt><dd id="allergy"></dd></div>
    <div><dt>Dietary needs</dt><dd id="diet"></dd></div>
    <div><dt>Emergency contact</dt><dd id="emergency"></dd></div>
  </dl>
  <div class="actions">
    <button id="checkin" class="success big-btn" type="button">${ic("check")} Check in</button>
    <button id="verify" class="big-btn hidden" type="button">${ic("verify")} Verify and check in</button>
    <button id="undo" class="danger hidden" type="button">${ic("undo")} Undo check-in</button>
    <a id="edit" class="button secondary hidden" href="#">${ic("edit")} Edit details</a>
    <button id="contact" class="secondary hidden" type="button">${ic("edit")} Update details</button>
    <button id="next" class="secondary" type="button">${ic("scan")} Next person</button>
  </div>
  <form id="contact-form" class="contact-form hidden" novalidate>
    <h2>Update details</h2>
    <p class="muted small">Phone and emergency contact. Anything else (name, email, gender, allergies): call an organiser.</p>
    <label>Phone <input name="phone" type="tel" autocomplete="off"></label>
    <label>Emergency contact name <input name="emergency_name" autocomplete="off"></label>
    <label>Emergency contact phone <input name="emergency_phone" type="tel" autocomplete="off"></label>
    <label>Relationship <input name="relationship" autocomplete="off"></label>
    <label id="confirm-row" class="check"><input name="gender_confirmed" type="checkbox"> <span id="confirm-text"></span></label>
    <p id="confirm-none" class="note hidden">No gender recorded: call an organiser.</p>
    <p id="contact-msg" class="small" role="status"></p>
    <div class="row">
      <button type="submit">${ic("check")} Save</button>
      <button id="contact-cancel" type="button" class="secondary">Cancel</button>
    </div>
  </form>
</section>` });

page({ file: "verify", title: "Verified attendees", css: ["forms"], mainClass: "wide", main: `
<header class="page-head">
  <h1>Verified attendees</h1>
  <p>Only ticked people get a pass email, a name tag, a room pair and check-in. Untick someone and they leave their room pair.</p>
</header>
<div class="toolbar-row">
  <div class="summary"><p id="counts" role="status">Loading…</p></div>
  <span class="spacer"></span>
  <a class="button secondary" href="person">${ic("add-person")} Add a person who did not register</a>
</div>
<section class="card list-card">
  <div class="row filters">
    <input id="q" type="search" placeholder="Search name or YSA number" aria-label="Search" autocomplete="off">
    <select id="show" aria-label="Show">
      <option value="all">Everyone</option>
      <option value="yes">Verified</option>
      <option value="no">Not verified</option>
      <option value="gender">Gender not confirmed</option>
    </select>
  </div>
  <ul id="list" class="people verify"></ul>
</section>` });

page({ file: "rooms", title: "Room pairs", css: ["forms", "rooms"], mainClass: "wide", main: `
<div class="screen-only stack">
  <header class="page-head">
    <h1>Room pairs</h1>
    <p>Verified attendees only. Women share with women, men with men. Once someone is checked in, their pass
      shows their roommate and room location.</p>
    <p data-role-only="organiser">Pairs are random but favour people from different wards and stakes who are close
      in age. Type where each room is in its box (or write it on the printout).</p>
  </header>
  <section class="card">
    <div class="summary"><p id="status" role="status">Loading…</p></div>
    <div id="gender-warn" class="warn hidden"></div>
    <div class="row">
      <button id="make" type="button" class="hidden">${ic("shuffle")} Make pairs</button>
      <button id="print" type="button" class="secondary hidden">${ic("print")} Print</button>
    </div>
  </section>
  <div id="picked" class="picked hidden" role="status">
    <span id="picked-text"></span>
    <button id="alone" type="button" class="secondary small">Own room</button>
    <button id="cancel" type="button" class="secondary small">Cancel</button>
  </div>
</div>
<section id="women" class="group"></section>
<section id="men" class="group"></section>
<section id="unknown" class="group screen-only"></section>` });

page({ file: "emails", title: "Pass emails", css: ["forms"], main: `
<header class="page-head">
  <h1>Pass emails</h1>
  <p>Each verified attendee with an email address gets one email with their own pass link. Nobody is emailed twice.</p>
</header>
<div class="summary"><p id="counts" role="status">Loading…</p></div>
<section class="card step">
  <h2>Send a test to yourself</h2>
  <form id="test">
    <label>Your email <input id="test-to" type="email" required></label>
    <p class="muted small">Uses a made-up participant, so no real data is sent.</p>
    <button type="submit" class="secondary">${ic("send")} Send test email</button>
    <p id="test-msg" class="small" role="status"></p>
  </form>
</section>
<section class="card step">
  <h2>Send to participants</h2>
  <form id="send">
    <label>How many now
      <select id="how-many">
        <option value="10">10, as a small first check</option>
        <option value="100">100</option>
        <option value="250">Everyone left (up to 250)</option>
      </select>
    </label>
    <p class="muted small">Gmail allows about 500 emails a day for the whole account, including your own mail.</p>
    <div class="row">
      <button id="send-btn" type="submit">${ic("send")} Send pass emails</button>
      <button id="stop" class="secondary hidden" type="button">Stop after this batch</button>
    </div>
    <p id="send-msg" class="small" role="status"></p>
  </form>
</section>` });

page({ file: "staff", title: "Staff accounts", css: ["forms"], main: `
<header class="page-head">
  <h1>Staff accounts</h1>
  <p>Volunteers can use the check-in desk only. Organisers can open every page, including all registration details.</p>
</header>
<section class="card">
  <h2>Add a person</h2>
  <p class="muted small">Creates their sign-in with a temporary password. Tell them the password in person,
    not in a group chat; they change it under My password. If they already have an account, only their role changes.</p>
  <form id="add">
    <label>Email <input id="email" type="email" autocomplete="off" required></label>
    <label>Role
      <select id="role">
        <option value="volunteer">Volunteer: check-in desk only</option>
        <option value="organiser">Organiser: everything, incl. all registration details</option>
      </select>
    </label>
    <label>Temporary password
      <span class="row"><input id="password" type="text" autocomplete="off" minlength="10" required>
      <button id="generate" class="secondary" type="button">${ic("shuffle")} New</button></span>
    </label>
    <button type="submit">${ic("add-person")} Add</button>
    <p id="add-msg" class="small" role="status"></p>
  </form>
</section>
<section class="card">
  <h2>People with access</h2>
  <p id="list-msg" class="muted small" role="status">Loading…</p>
  <ul id="list" class="people"></ul>
</section>` });

page({ file: "account", title: "My password", css: ["forms"], main: `
<header class="page-head">
  <h1>Change my password</h1>
  <p>Signed in as <strong id="who"></strong></p>
</header>
<section class="card">
  <form id="change">
    <label>New password <input id="pw1" type="password" autocomplete="new-password" minlength="10" required></label>
    <label>New password again <input id="pw2" type="password" autocomplete="new-password" minlength="10" required></label>
    <p class="muted small">At least 10 characters.</p>
    <button type="submit">${ic("check")} Save password</button>
    <p id="msg" class="small" role="status"></p>
  </form>
</section>` });

page({ file: "person", title: "Person details", current: "verify", back: "verify", backLabel: "Verified attendees", backId: "back", css: ["forms"], main: `
<header class="page-head">
  <h1 id="title">Add a person</h1>
  <p id="intro">For confirmed attendees who did not register. They are added as verified.
    Fill in what you know now; the rest can be captured when they arrive.</p>
  <p id="number" class="small"></p>
</header>
<section class="card">
  <form id="form" class="grid-form">
    <fieldset>
      <legend>Who they are</legend>
      <label>Full name <input name="full_name" required autocomplete="off"></label>
      <label>Name for the tag (optional) <input name="preferred_name" autocomplete="off"></label>
      <label>Gender
        <select name="gender">
          <option value="">Not known</option>
          <option>Female</option>
          <option>Male</option>
        </select>
      </label>
      <label class="check"><input name="gender_confirmed" type="checkbox"> Gender confirmed with the person</label>
    </fieldset>
    <fieldset>
      <legend>Unit</legend>
      <label>Stake / district / mission <input name="stake" list="units" autocomplete="off"></label>
      <datalist id="units"></datalist>
      <label>Ward / branch <input name="branch_ward" autocomplete="off"></label>
    </fieldset>
    <fieldset>
      <legend>Contact</legend>
      <label>Phone <input name="phone" type="tel" autocomplete="off"></label>
      <label>Email <input name="email" type="email" autocomplete="off"></label>
    </fieldset>
    <fieldset>
      <legend>Emergency and care</legend>
      <label>Emergency contact name <input name="emergency_name" autocomplete="off"></label>
      <label>Emergency contact phone <input name="emergency_phone" type="tel" autocomplete="off"></label>
      <label>Relationship <input name="relationship" autocomplete="off"></label>
      <label>Allergies <input name="allergy" autocomplete="off"></label>
      <label>Dietary needs <input name="diet" autocomplete="off"></label>
    </fieldset>
    <div class="form-end">
      <button type="submit">${ic("check")} Save</button>
      <p id="msg" class="small" role="status"></p>
    </div>
  </form>
</section>` });

// ---- tags (laptop page; print CSS hides the shell)
page({ file: "tags", title: "Name tags", css: ["tags"], mainClass: "wide tags-main", main: `
<div class="toolbar">
  <label>Sort
    <select id="sort">
      <option value="unit">Unit, ward, then surname</option>
      <option value="surname">Surname</option>
      <option value="number">Registration number</option>
    </select>
  </label>
  <label>Size
    <select id="size">
      <option value="100">100 × 140 mm</option>
      <option value="a6">A6 · 105 × 148 mm</option>
    </select>
  </label>
  <label class="check"><input id="unit-break" type="checkbox" checked> New sheet per unit</label>
  <input id="filter" type="search" aria-label="Only these" placeholder="Only these: names or YSA numbers, comma-separated">
  <span id="count" class="muted small"></span>
  <span class="spacer"></span>
  <button id="print" type="button">${ic("print")} Print or save as PDF</button>
</div>
<p class="help note"><strong>Size:</strong> print <strong>one sheet first</strong> and slide a tag into a holder. If it is loose, choose A6;
  if A6 is cut off at the edges by the printer or doesn't fit, use 100 × 140 mm.</p>
<p class="help note">Print on A4 at <strong>100% scale</strong> ("Actual size"), with <strong>background graphics on</strong>.
  Cut along the dashed lines. Check the names on screen first: line 1 is the preferred name (or first name), line 2 the surname.
  Unit comes from what people typed as their stake. Units outside Botswana print as typed; answers that say only
  "District" or "Stake" print a line to write the unit in by hand (last pile).</p>
<p id="status" class="help" role="status">Loading…</p>
<div id="copies" class="help copies hidden">
  <p id="copies-msg" role="status"></p>
  <button id="make-copies" type="button" class="secondary">${ic("camera")} Make small copies</button>
</div>
<div id="sheets" class="sheets"></div>` });

// ---- home + sign-in (index): both in the page; role.js / index.js decide which shows, no flash.
const homeTiles = [
  ["checkin", "scan", "Check-in desk", "Scan passes or search by name", null, "primary"],
  ["verify", "verify", "Verified attendees", "Who is coming, add or edit people", "organiser"],
  ["tags", "tags", "Name tags", "Print tags, 4 per A4 sheet", "organiser"],
  ["rooms", "rooms", "Room pairs", "Who shares with whom, and where", null],
  ["emails", "mail", "Pass emails", "Send each person their pass link", "organiser"],
  ["staff", "staff", "Staff accounts", "Add volunteers and organisers", "organiser"],
  ["account", "key", "My password", "Change your password", null],
];
fs.writeFileSync(OUT + "index.html", `${head("YSA 2026 staff", ["index"], "index")}
<body>
<div id="signin-screen" class="signin-screen">
  <div class="signin-art">
    <img class="art-logo" src="img/logo-400.png" width="400" height="490" alt="">
    <p class="art-sub">Botswana YSA Conference 2026<br>Palapye, 17–21 December</p>
  </div>
  <main class="signin-panel">
    <h1>Staff sign-in</h1>
    <p class="muted">For organisers and check-in volunteers.</p>
    <form id="signin">
      <label>Email <input id="email" type="email" autocomplete="username" required></label>
      <label>Password <input id="password" type="password" autocomplete="current-password" required></label>
      <button type="submit">Sign in</button>
      <p id="signin-error" class="error" role="alert"></p>
    </form>
  </main>
</div>
<div id="menu" class="shell">${shell({ current: "./", title: "YSA 2026 staff" })}
  <main class="content">
    <section class="hero">
      <p class="hello">Dumela</p>
      <p class="hero-count"><strong id="home-in">–</strong> <span>of <span id="home-total">–</span> checked in</span></p>
      <div class="bar-track" aria-hidden="true"><div id="home-bar" class="bar-fill"></div></div>
      <p class="hero-sub">Conference 17–21 December, Majestic 5 Hotel, Palapye</p>
    </section>
    <p id="no-role" class="warn hidden">This account is not on the staff list. Ask an organiser to add you.</p>
    <nav id="links" class="tiles" aria-label="Pages">
${homeTiles.map(([href, icon, label, sub, role, cls]) => `      <a class="tile${cls ? " " + cls : ""}" href="${href}"${role ? ` data-role-only="${role}"` : ""}>${ic(icon, "i i-lg")}<span><strong>${label}</strong><small>${sub}</small></span></a>`).join("\n")}
    </nav>
    <p class="muted small signed-in">Signed in as <strong id="who"></strong> (<span id="role"></span>). <button id="signout" class="secondary small" type="button">${ic("logout")} Sign out</button></p>
  </main>
</div>
</body>
</html>
`);
