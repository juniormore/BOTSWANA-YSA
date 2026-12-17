# Decision log

Format: ID · date · decision · alternatives ruled out · why · decided by.
Do not edit past decisions. Supersede them with a new entry that references the old ID.

---

### D-001 · 2026-12-13 · Same working rules as the permit-tracker project
- **Decision:** CLAUDE.md, memory docs, decision log, branch + PR per change with "What to check".
- **Why:** User's standard. **Decided by:** user.

### D-002 · 2026-12-13 · Supabase settings come from a git-ignored `config.js`
- **Decision:** URL and publishable key live in `config.js` (copied from `config.example.js`);
  `supabase-client.js` creates the one shared client for both pages.
- **Ruled out:** Keys inline in each page (was 3 copies); a build step with env vars (no Node
  tooling yet, and it changes deployment days before the event).
- **Why:** User asked to remove hardcoded keys. Note: the key is a *publishable* key, which is
  designed to be public. Real protection is RLS (Q-002). The old key stays in git history; no
  rotation needed for a publishable key [agent assessment, confidence high: Supabase API keys docs,
  https://supabase.com/docs/guides/api/api-keys].
- **Decided by:** user (goal), agent (mechanism).

### D-003 · 2026-12-13 · Stay a static site on Cloudflare Pages; no Next.js
- **Decision:** Keep plain HTML/JS in `public/`; deploy with Wrangler (`pnpm deploy`). Check-in is
  built as another page in the same site.
- **Ruled out:** Moving to the permit-tracker stack (Next.js + Vercel) before the conference.
- **Why:** User chose "whatever is easiest to set up and push given the time"; the live site is
  already on Cloudflare. Revisit after 2026-12-21 if needed. Supersedes Q-004.
- **Decided by:** user (criteria), agent (choice). Confidence: high for before the event.

### D-004 · 2026-12-13 · Tooling: Node LTS via nvm, pnpm, project-local Supabase CLI and Wrangler
- **Decision:** `.nvmrc` = `lts/*`; Supabase CLI and Wrangler are devDependencies (`pnpm exec ...`).
- **Ruled out:** Windows Node from WSL (was on PATH via `/mnt/c`; mixes line endings and paths);
  global CLI installs (versions drift between machines).
- **Why:** Same setup on any machine after `pnpm install`. **Decided by:** agent.

### D-005 · 2026-12-13 · Live database is read via read-only queries; changes go through reviewed migrations
- **Decision:** Inspect production only with `supabase db query --read-only` (or the advisors).
  Changes are written as files in `supabase/migrations`, and applied only after the user approves each one.
  Snapshot of the current state lives in `supabase/snapshots/` (reference, not a migration).
- **Ruled out:** `supabase db pull` (writes to the remote migration-history table); `pg_dump` via the
  CLI (pooler rejected the temporary login, EAUTHQUERY).
- **Why:** 223 real registrations, event in 4 days. **Decided by:** agent; user approves each change.

### D-006 · 2026-12-13 · Public sign-ups disabled on the live project
- **Decision:** `auth.enable_signup = false`. Organisers / volunteers are invited from the dashboard.
- **Ruled out:** Leaving sign-ups on with tighter RLS only (RLS allowlist still planned, but the setting
  closes the hole now).
- **How:** `supabase config push` from a one-setting config (diff showed exactly 1 change).
- **Why:** With sign-ups on, anyone could read every registration. **Decided by:** user.

### D-007 · 2026-12-13 · The repo follows the live site; deploy as a Worker with static assets
- **Decision:** `public/` now holds the files served live (index.html, app.js, checkin.html; admin.html
  and styles.css were identical), with the config change from D-002 re-applied. `wrangler.jsonc` targets
  the Worker `ysaconference`; `pnpm dev` = `wrangler dev`, `pnpm run deploy` = `wrangler deploy`.
- **Ruled out:** Keeping the WhatsApp copy (older: wrote the unused `reg_number`, sent QR data to
  quickchart.io); `wrangler pages deploy` (the live site is a Worker, not Pages). Partly supersedes D-003.
- **Why:** The live site is what participants used; deploying the WhatsApp copy would have broken it.
- **Decided by:** agent (user gave the URL). Not deployed.

### D-008 · 2026-12-13 · Check-in scope (user's answers)
- Check-in is **once, on arrival**. Venue (Majestic 5 Hotel, Palapye) has wifi.
- Check-in staff see emergency contacts, allergies and dietary needs; **not payment status**
  (not reliably updated).
- Tags: printed by **Tue 15 Dec**, **no photos**, designed on Canva's free plan.
- Emails from a **dedicated Gmail account** (user will create it).
- **Decided by:** user.

### D-009 · 2026-12-13 · Staff app + pass pages on a new Worker in the user's Cloudflare account
- **Decision:** Keep registration on the author's Worker untouched. Deploy staff pages (admin,
  check-in, tag printing) and participant pass pages to a new Worker in the user's account.
- **Ruled out:** Redeploying the whole site from the user's account (two live registration sites);
  waiting for deploy permission on the author's Worker (requested, no answer; event in 4 days).
  Keeping the same URL is impossible from another account (the workers.dev subdomain is per account).
- **Decided by:** user (constraint, no two live versions), agent (split by purpose). [agent proposal, confirm]

### D-010 · 2026-12-13 · Emails via Supabase Edge Function + Gmail SMTP
- **Decision:** Edge Function sends through Gmail SMTP with an app password (Supabase secret).
- **Ruled out:** Resend (no verified domain; only sends to the owner without one); Apps Script MailApp
  (100 recipients/day on consumer accounts). Gmail SMTP: 500 messages/day for personal accounts
  (https://developers.google.com/workspace/gmail/imap/imap-smtp), possibly lower for new accounts
  (https://support.google.com/mail/answer/22839), so send in 2 batches.
- **Decided by:** user (Gmail), agent (mechanism). [agent proposal, confirm]

### D-011 · 2026-12-13 · Send from the user's own Gmail (supersedes "dedicated Gmail account" in D-008)
- **Decision:** Pass emails go out from the user's personal Gmail via SMTP + app password (needs 2-Step
  Verification on the account). The user sets the app password as a Supabase secret themselves.
- **Trade-offs accepted:** participants see the user's personal address and replies come to it; the
  500/day limit is shared with the user's normal mail. Upside: an established account is less likely
  to land in spam than a new one.
- **Decided by:** user.

### D-012 · 2026-12-13 · Staff access model: `staff` table, two roles, check-in only through functions
- **Decision:** `public.staff` (organiser / volunteer). Organisers read the `registrations` table (admin
  page, tags); volunteers have **no table access** and use `staff_find` / `check_in` / `checkin_counts`,
  which return only check-in fields (no DOB, email, payment, endorsement). Organisers can `undo_check_in`
  and `set_staff_role`. Anon reads one pass via `get_pass(token)`. Replaces "any signed-in user reads
  everything" (Q-002a) and adds organiser reads for payment proofs / endorsements (Q-002c).
  Migration `20261213200000_staff_access_and_checkin.sql`, 12 access tests pass locally (`pnpm test:db`).
- **Ruled out:** a volunteer SELECT policy on the table (RLS is per row, not per column: volunteers would
  see DOB and payment data); a separate pass table (one column on `registrations` is simpler).
- **Decided by:** user (roles, database first); agent (mechanism). Not applied to live yet.

### D-013 · 2026-12-13 · Local test database built from a baseline migration
- **Decision:** `20261001000000_baseline_live_schema.sql` recreates the pre-existing live schema so
  `supabase start` works. It must never run on live; it should be marked applied there with
  `supabase migration repair` (a write to the migration-history table only: needs user approval, Q-010).
- **Decided by:** agent.

### D-014 · 2026-12-13 · Name tags generated by the staff app, not designed in Canva (supersedes Canva in D-008)
- **Decision:** `staff/public/tags.html` (organisers only) prints 100 × 140 mm tags, 4 per A4, with
  original cloud artwork in the style of the user's example (Canva elements not copied). Big preferred
  name (else first name) + surname, ward · stake, QR = `YSA26:` + pass token, registration number.
  Middle names are left off. ALL-CAPS / all-lowercase names are tidied to Title Case.
- **Ruled out:** Canva design (user may not manage it; Canva free plan has no bulk data merge [assumption]).
- **Decided by:** user (asked the agent to design it); agent (design). Size is [assumption]: Q-009a.

### D-015 · 2026-12-13 · Staff app: own folder, own Worker, libraries copied into the repo
- **Decision:** `staff/` (wrangler `ysa-staff` in the user's Cloudflare account, D-009), ES modules,
  supabase-js 2.120.0, qrcode-generator 2.0.4 and Poppins copied into `staff/public/vendor|fonts`
  (pinned, no CDN), CSP in `staff/public/_headers` allows scripts only from the site itself.
- **Ruled out:** CDN with integrity hashes (still a third-party runtime dependency during check-in).
- **Decided by:** agent.

### D-016 · 2026-12-13 · Staff access applied to live (user-approved)
- Migration applied with the Supabase connector; live recorded it as **20261213181341** (D-012 names
  the draft file 20261213200000; the file was renamed to match). Baseline 20261001000000 recorded as
  applied (history row only, D-013). The 3 existing accounts are organisers (user: all 3 are).
- Verified on live: 225 rows, 225 distinct pass tokens; anon reads no registrations, no staff, no photos;
  anon cannot call staff_find. Advisor warnings for the new functions are by design (each checks the role).
- **Decided by:** user (approval), agent (execution).

### D-017 · 2026-12-13 · Tags: no QR; unit + help line; grouped by unit
- **Decision:** Remove the QR from the tag (a worn tag's QR would reveal the pass page, which will show
  room numbers). Tag shows ward, the official unit in a blue band, registration number, and an
  optional help line typed in at print time (not stored). Sort = unit, then surname; each unit starts
  a new sheet. Units (user): Gaborone Botswana Stake; Francistown Botswana District; Kanye Botswana
  District; Botswana/Namibia Mission. Matched by keyword on the **stake field only** (user's instruction);
  the rest (24 on 2026-12-13) print last as "Check unit" for a person to sort. Mapping in the page only:
  no data changed. Tests: `pnpm test`.
- **Duplicates on check-in (user accepted default):** volunteer sees "possible duplicate, call an
  organiser"; only organisers can check that person in. Organisers clear duplicates before the day.
- **Decided by:** user (choices), agent (proposal and mechanism).

### D-018 · 2026-12-14 · Pass page and check-in page built (not deployed)
- **Pass page** `staff/public/pass.html?t=<token>`: no sign-in; shows name, ward · stake, registration
  number, checked-in state and a QR = `YSA26:` + token (no personal data in the QR). Uses `get_pass` (live).
- **Check-in page** `staff/public/checkin.html` (volunteers + organisers): scan QR or search name /
  phone / YSA number; card with photo, allergies, diet, emergency contact; check in once; live counter;
  organisers can undo. Scanner reads the pass QR, a pass link, or the old success-page QR (uses only the
  registration number in it, Q-008c). Camera: BarcodeDetector where available, else jsQR 1.4.0 (vendored).
- **Duplicate rule (D-017) moved into the database** [agent proposal]: draft migration
  `20261214090000_checkin_duplicate_guard.sql`: same name (case/spaces ignored) = possible duplicate;
  `check_in` refuses volunteers, organisers can override; `checkin_duplicates()` lists the other records.
  Not applied to live. Without it the page shows no duplicate warning and volunteers can check duplicates in.
- **Ruled out:** duplicate check only in the page (bypassable, breaks security rule 1); matching on phone
  (26 rows share a phone vs 12 by name on live, families share phones).
- Tests: `pnpm test` 8/8, `pnpm test:db` 13/13, `node staff/tests/e2e-checkin.mjs` (browser, fake camera) OK.
- **Decided by:** user (build these two pages), agent (design).

### D-019 · 2026-12-14 · Check-in desk: scan mode, live search, auto check-in on scan
- User tested on Android (pass on laptop screen, phone camera): scanning fast. User asked:
  scan mode stays on for the next person; search without pressing Search; no Check in tap when there
  are no duplicates. User will clean up duplicates.
- **Decision:** after a scan the person is checked in automatically (unless already checked in or a
  possible duplicate); "Scan next person" reopens the camera; the same pass is ignored for 10 s.
  Results appear while typing (3+ characters). **From a search list, staff still tap Check in** (user confirmed 2026-12-14)
  : a wrong tap on a similar name can't be undone by a volunteer.
- Tests: e2e (scan auto check-in, camera returns, no re-read, duplicate not auto-checked-in) OK.
- **Decided by:** user (behaviour), agent (search-tap exception).

### D-020 · 2026-12-14 · Tags: no help line; outside units as typed; write-in box
- Help line dropped (number unknown). Stakes outside the 4 Botswana units print as typed (tidied case),
  e.g. "Pretoria South Africa Mission", and share one pile after the official units. Answers that are only
  "District" / "Stake" (9 on live) print a "Unit:" box to fill in by hand, last pile. "Stake" treated like
  "District" [assumption]. Tag size: someone else decides. **Decided by:** user; agent (layout).

### D-021 · 2026-12-14 · Public registration closed in the database (applied to live)
- Migration 20261214174849: trigger refuses inserts from anon/authenticated with "Registration for the YSA
  Conference 2026 is closed. Please contact the organisers."; anon insert policy and the 7 anonymous upload
  policies dropped (closes Q-002d). The author's registration page is unchanged (we can't deploy it): a
  visitor sees an upload error or the closed message. Walk-ins: added by the agent on request (database role).
- Verified on live: public insert → 401 with the message; anonymous upload → refused; 227 rows.
- **Decided by:** user (close it), agent (mechanism).

### D-022 · 2026-12-14 · No database duplicate guard; duplicates are cleaned up instead
- User skipped the guard; draft kept in `supabase/drafts/` (not a migration). The page still shows a warning
  if the function ever exists. Supersedes the database part of D-018. **Decided by:** user.

### D-023 · 2026-12-14 · Pass emails sent from the conference Gmail (supersedes D-011)
- A conference Gmail account sends the pass emails; its owner will send the app password (to be stored as a
  Supabase secret, never in the repo or chat). **Decided by:** user.

### D-024 · 2026-12-14 · Photos on name tags (supersedes "no photos" in D-008)
- User: the form asked for a badge photo, so tags include it. Round photo above the name; people without a
  photo (32 of 227) get their initials in the circle. Clouds made smaller to fit. Photos load with
  short-lived signed links (organisers only). 7 photos are iPhone HEIC: Chrome/Edge can't show them, the page
  lists those people (Safari on a Mac/iPhone can). ~130 MB to load: print on wifi.
- **Decided by:** user (photos), agent (layout, fallbacks).

### D-025 · 2026-12-14 · Pass emails from the user's own Gmail; wording approved (supersedes D-023's sender)
- The conference Gmail owner can't produce an app password; the user's own Gmail sends instead (address kept
  in the Supabase secret GMAIL_USER, not in the repo). Sender name stays "YSA Conference 2026".
- Wording approved, plus a line "Your place at the conference is confirmed." (emails go to verified people
  only). Ruled out: Outlook/Hotmail (port 587 blocked in Edge Functions). **Decided by:** user.

### D-026 · 2026-12-14 · Verified attendees
- Organisers keep a "verified" switch per registration (Verified attendees page; also "Verify and check in" on
  the check-in card, organisers only). Only verified people get the pass email, a name tag, a room pair and
  check-in; the desk still finds unverified people and tells volunteers to call an organiser.
- First list: a PDF + text messages from the user, full names only; matched by name by the agent, unmatched
  names reported back. Anyone missed is handled on the day. Unticking someone always asks first (user).
  **Decided by:** user (rules), agent (design).

### D-027 · 2026-12-14 · Room pairs printed, room numbers written in by hand
- No hotel room data. Verified women with women, men with men; one person may be alone (odd count).
  Organisers can swap people, move someone into a room with space, or give someone their own room, then print.
- Pairing rule (user): random, but people more likely not to know each other and to get along.
  [agent proposal, user to confirm] read as: avoid same ward (strong) and same stake/district (weaker), prefer
  age within 3 years; random order breaks ties. **Decided by:** user (rules), agent (scoring).

### D-028 · 2026-12-14 · People added by organisers; gender confirmation before rooms
- Organisers can add confirmed attendees who never registered (Verified attendees → "Add a person"; numbers
  YSA-2026-A001…) and edit anyone's details (also from the check-in card). Details are captured on arrival;
  the check-in card says what's missing.
- "Gender not confirmed" flag: all 20 people added from the 2026-12-14 list start unconfirmed (genders given by
  the user, some guessed; one unknown). The room pairs page lists and marks them, and asks before pairing.
  Changing someone's gender takes them out of their room pair.
- List answers (user): Boikanyo Antonio Kgotlaetsile is kept (the other "Antonio Kgotlaetsile" record stays
  unverified); Katlo/Charity Katso Bokitla, Angelina Mabe (registered ward), Kristine, Thato are the same
  people; two names corrected to the official names. Registered people not on the list stay unverified.
- **Decided by:** user (rules and answers), agent (design).

### D-029 · 2026-12-14 · Staff app and pass page redesign; no sign-in flash
- **Why:** user: "plain, not modern, dull colours, no icons, doesn't seem responsive"; pages flashed the
  sign-in page between pages. User chose the bigger scope (full redesign).
- **Design** [agent proposal, user to judge on screenshots]: colours from the Botswana flag (sky blue, black
  band edged in white as the signature stripe, navy for actions), sand for "needs attention", green for
  checked in. Bricolage Grotesque headings + Poppins text, Lucide icons (sprite in `img/icons.svg`, ISC),
  all copied into the repo (D-015, no CDN). Phone: navy top bar with back + account button; laptop: sidebar.
  Flat bordered panels, no shadows. Page shell generated identically on every page.
- **Flash fix:** `js/role.js` (runs before drawing) reads the role remembered for the browser tab
  (sessionStorage) so the page draws in the right state at once; auth.js still checks the role with the
  database every load and reloads if it changed. Display only: the database rules (RLS/functions) are unchanged.
  Pages that open one record stay blank until it is loaded (no empty-form flash).
- **Unchanged on purpose:** printed name tag (pinned to its old styles; layout verified identical to before
  by measurement), room-pair printout, all element IDs, every database call.
- **Decided by:** user (scope, direction), agent (design).

### D-030 · 2026-12-15 · Overnight stress test: speed and double-tap fixes (staff app)
- **Why:** user: "Some actions take time to load or complete. Fix whatever you can." Tested on the local stack
  with 250 fake people and ~180 MB of fake photos, simulated venue wifi (250 ms latency, 2 Mbit/s).
- **Changed (front end only, no database change, NOT deployed):**
  - QR decoder (jsQR, 250 KB) no longer in the check-in page head; fetched in the background only on phones
    without a built-in QR reader (iPhone). Check-in desk ready 2.2 s → 1.1 s.
  - Pages list every module they import (`modulepreload`, generated) and `_headers` lets browsers keep
    `vendor/` and `fonts/` for a year (versioned names; a changed file needs a new name) and `img/` for an hour.
    Other pages ~0.25 s faster (~20%).
  - Name tags: the tab reuses its photo links for 50 min, so reopening the page shows photos from the browser
    cache (1.5 s instead of ~11 min on slow wifi). Links cleared on sign-out.
  - Busy state on every action button (spinner, can't be pressed twice): sign in, check in, verify, undo,
    test email, add staff, change role, remove access, password, room swaps. Undo double tap gave two
    confirm boxes and two calls; now one. Icons no longer wiped when button text changes.
  - Duplicate-guard check (function not on live, D-022): asked on the first card only, not every card.
- **Not changed (needs the user):** search draft (`supabase/drafts/staff_find_partial_number.sql`, Q-013c);
  photo size (Q-021). **Decided by:** agent [agent proposal, user to review before deploying].

### D-031 · 2026-12-15 · Search by part of a YSA number; small photo copies (originals kept)
- **User:** "Volunteers will type short numbers like A014, we can resize images but keeping the original ones
  as backup." (Resolves Q-013c and Q-021.)
- **Search** (migration `20261215033426_staff_find_partial_number`): a search with a letter in it also matches
  part of the YSA number ("A014", "a014"); digits alone stay a phone search; spacing in names ignored; typed
  % and _ are plain characters. Before, "A014" listed other people whose phone contains "014".
- **Photos** (migration `20261215033435_profile_photo_thumbs` + Name tags page): an organiser presses
  "Make small copies" once (good connection); the browser shrinks each photo to 480 px JPEG and stores it as
  `thumbs/<original name>.jpg` in the same private bucket. Pages use the copy, else the original.
  Storage rule: organisers may only ADD files under `thumbs/`; no update/delete, so originals can't be
  overwritten or removed from the browser. Local test: 170 MB → 5.6 MB; tags page on slow wifi ~11 min → 27 s.
  HEIC photos can only be converted in Safari (Chrome can't read them).
- **Ruled out:** Supabase image resizing (Pro plan only; project is on Free); resizing originals in place
  (user wants them kept); a script with the service-role key (key would have to leave the dashboard).
- **Decided by:** user (what), agent (how) [agent proposal: the thumbs/ write rule, 480 px size].

### D-032 · 2026-12-15 · A press before a page is ready is held, never lost
- **User:** on Pass emails, "nothing happens when I click … sometimes asks for confirmation but that comes
  after a while". Cause (reproduced in a test): pages draw before their script is ready (D-029); a press in
  that gap made the browser reload the page, so the press was lost. Also the Send button showed no progress
  while counting, so repeated presses each produced their own confirm box.
- **Fix:** `role.js` stops every form from being sent the browser's own way; a press before the page is ready
  is held (spinner) and passed on when the page script calls `pageReady()` (`ui.js`). Send pass emails shows a
  spinner from the first press until sending ends; more presses are ignored. Server unchanged: logs showed
  counts answer in ~0.2 s and each person is claimed once (no duplicate emails).
- **Decided by:** agent [agent proposal], on the user's report.

### D-033 · 2026-12-15 · Staff site can be deployed from GitHub, with an approval step
- **User:** away from the WSL machine; deploy is urgent; chose "the GitHub way" over waiting.
- **What:** `.github/workflows/deploy-staff.yml` runs `wrangler deploy --config staff/wrangler.jsonc` on a push
  to `claude/pensive-davinci-ntxoco` that touches `staff/`. The job uses GitHub environment
  `staff-production`; the Cloudflare token is a secret of that environment only. With the user as required
  reviewer, each deploy waits for "Approve" in GitHub. `config.js` (git-ignored) is built from repo variables
  if set, else copied from the live site; the job refuses anything but URL + publishable key.
- **Ruled out:** cloud-session deploy (proxy 401 on asset upload, Q-011c); Cloudflare Workers Builds (needs
  dashboard Git link to a repo the author owns) [assumption: not checked in detail].
- **Risk:** without a required reviewer, a push to the branch deploys straight to live.
- **Decided by:** user (route); agent (details) [agent proposal].

### D-034 · 2026-12-15 · Changing someone's email re-queues their pass email
- **User:** organisers will correct emails over the next days; approved the database change.
- **What:** trigger `registrations_resend_pass` (migration 20261215065858, live): when `email` really changes
  (ignoring spaces/capitals), `pass_emailed_at` and `pass_email_error` are cleared, so "Send pass emails"
  sends again, to the new address. Covers the staff site and the Supabase dashboard. Pass link unchanged.
- **Ruled out:** one-off resets by number (only fixes today's list); per-person "send again" button (needs a
  site deploy; can be added later).
- **Limit:** emails corrected BEFORE this went live (2026-12-15 ~07:00 UTC) are not re-queued; no record of who.
- **Tests:** `supabase/tests/resend-pass.test.mjs` (6); all 37 database tests pass locally.
- **Decided by:** user (approved); agent (trigger rather than function change) [agent proposal].

### D-035 · 2026-12-15 · Name tag redesign: conference logo, real temple, cleaner look (supersedes D-024 layout)
- **User:** sent the conference logo art, a tag mockup ("not the biggest fan": gold swirls, busy background,
  general style) and a photo of the holders (said to be A6, unconfirmed). Temple OK as it is for a Church
  calling; a real one only. No QR (D-017 stands), no role band (roles not collected). Print today.
- **What:** logo at top on a soft blue wash; rounded photo; big preferred name + surname in capitals; ward;
  unit pill; temple strip (Johannesburg South Africa Temple from the Church's site, tinted, fade baked into
  the image so it prints the same in every PDF) with a navy bar: "Botswana YSA Conference 2026" + number.
  Size switch: 100 × 140 mm (default) or A6 105 × 148 mm; still 4 per A4. Logo cut out of the JPG.
- **Ruled out:** mockup's temple (not a real temple; Botswana has none); gold/gradient frame; QR; role band.
- **Check:** print one sheet, test in a holder, then choose the size. [assumption] holders are ~A6.
- **Decided by:** user (content, temple, no QR/role); agent (layout) [agent proposal].

### D-036 · 2026-12-15 · Conference logo on the pass page and staff site
- **User:** add the logo to the pass page and staff site (pass email not asked for now).
- **What:** pass page header shows the full logo on a white-to-soft-blue top (replaces the text title and
  cloud); staff sidebar shows the emblem in a white tile; sign-in shows the logo on a white card (replaces the
  big title text). Web copies: `logo-400.png` (24 KB), `logo-emblem-128.png` (3 KB); `logo.png` stays for print.
- **Tests:** e2e checkin, rooms, staff, emails pass; unit 19/19; screenshots show no sideways scrolling.
- **Decided by:** user (where); agent (layout) [agent proposal].

### D-037 · 2026-12-15 · Staff site deploys automatically when a change is merged into `main`
- **User:** chose "deploy automatically on merge to main" (over deploying from a work branch or manual only),
  and asked to delete the old merged branch (user deletes it in GitHub; proxy blocks it here) `claude/confident-bohr-1mlaou` (0 own commits, all in `main`).
- **What:** `deploy-staff.yml` now runs on a push to `main` that touches `staff/` (a PR merge is such a push),
  plus "Run workflow" by hand. The `staff-production` approval step stays. Supersedes the branch in D-033.
- **Ruled out:** deploying from each work branch (branch name had to be edited each time; live could differ
  from `main`); manual only (easy to forget).
- **Trade-off:** an urgent fix goes live only after its PR is merged (or by "Run workflow" on its branch).
- **Decided by:** user.

### D-038 · 2026-12-16 · Roommate and room location on the pass page and the check-in card
- **User asked:** participants see who they are paired with, and later where their room is, only once checked in.
- **User chose:** shown once *the viewer* is checked in (roommate need not be); roommate's name + ward/stake;
  organisers type each room's location. Ruled out by the user: "both checked in", "organisers publish first",
  name only, name + phone, pairs only for now.
- **What** [agent design]: migration `20261216190929_room_on_pass.sql`: table `room_places` (room_no → text,
  organisers read; changes only via `set_room_place`); a room nobody is left in loses its place (statement
  trigger), so "Start again" clears all places and a swap keeps the place with the room; `get_pass` also
  returns has_room / room_place / roommate_name / roommate_ward / roommate_stake, all null until checked in.
  Room pairs page: a location box per room (saved on leaving the box), printed instead of "Room ______".
  Pass page: "Your room" box. Its page is not live-updating: participants reopen/refresh the link after check-in.
- **Order matters:** apply the migration to live BEFORE the staff site is deployed (the new pages need
  `room_places` and the new `get_pass` columns; the old site works with the new database).
- **Trade-off:** anyone holding a checked-in person's pass link sees the roommate's name and ward/stake.
- **Applied to live 2026-12-16 (user-approved):** `20261216190929_room_on_pass`. Checked read-only: room_places
  empty + RLS on, anon can't read it or call set_room_place, get_pass hides room fields before check-in,
  227 people in 114 rooms unchanged. Advisors: only the existing "definer function callable" pattern.
- **How participants learn it (user, 2026-12-16): options 1 + 2:** reopen their pass link, AND the check-in card
  shows "Room: <location> · shares with <name>" so the desk tells them (also reaches people without a pass
  email). Migration `20261216191713_room_on_checkin_card.sql` (card_of gets has_room / room_place /
  roommate_name; volunteers still can't read the room tables). Applied to live 2026-12-16 (user-approved):
  227 verified, 227 with a room, 226 with a roommate, 0 locations yet. Printed list = backup.
- **Room locations (user):** the hotel's room list comes on the morning of 17 Dec; organisers type locations as
  soon as they get them, before the first arrivals around 13:00. The hotel checks people in its own way.
- Tests: `pnpm test:db` 44/44 (7 new), unit 19/19, `e2e-rooms` (location box, pass before/after check-in,
  phone width, print), `e2e-checkin` OK. **Decided by:** user (rules), agent (mechanism).

### D-039 · 2026-12-16 · No email at check-in
- User skipped a room email per check-in (agent listed: wrong if location typed later or pair changes; 21 without
  email; new failure point at the desk). Pass link + desk cover it. **Decided by:** user.

### D-040 · 2026-12-16 · "Save QR as image" on the pass, for offline check-in
- User: a download button so people can show their QR at the desk without internet.
- Image (1080×1560 PNG, built on the phone): logo, name, ward · stake, QR, registration number. **No room
  details** [agent proposal]: a saved copy can't update when a room or pair changes. Phones with file sharing
  get the share sheet (iPhone: "Save Image" to Photos); others download the file.
- Ruled out: Apple/Google Wallet (developer accounts + certificates, not possible before 17 Dec); PDF/print.
- Test: e2e-rooms decodes the QR from the saved image back to the person's pass. Not tested on a real iPhone.
  **Decided by:** user (image, offline QR), agent (contents, mechanism).

### D-041 · 2026-12-16 · Pass page tightened
- User: logo header too long, wording bulky, save message adds more; roommate first then room at the bottom;
  icons for download, roommate, room.
- What [agent design, user to judge on screenshots]: header = small emblem + "YSA Conference 2026 · 17–21 Dec ·
  Palapye" (about a third of the old height); full-name line and "Registration" label dropped (number shown
  alone); one short privacy line; "Save QR" button with a download icon; message "Saved. It works offline at
  check-in."; room box at the bottom: Roommate (person icon) then Room (door icon). Icons inlined in the page
  (Lucide, ISC) so a cached icon sprite can't hide them. The saved image still uses the large logo.
- Tests: e2e-rooms (order roommate → room, save + QR decode) and e2e-checkin pass; unit 19/19.
  **Decided by:** user (what), agent (layout, wording).

### D-042 · 2026-12-16 · Pass updates by itself; Save QR = press and hold; saved image has the room
- **User:** the download didn't put the image in the gallery; the pass should change at check-in without a
  reload (roommate + room appear); the saved image should hold everything shown at that moment.
- **Save:** "Save QR" opens a sheet with the image; people press and hold it → "Save to Photos" (iPhone) /
  "Download image" (Android). Replaces the share sheet / file download of D-040. Not tested on real phones.
- **Live updates:** the page asks the database every 4 s until check-in, then every 60 s (room location may be
  typed later); only while the page is on screen, and once more on coming back to it. Indexed lookup; worst case
  ~230 open passes ≈ 57 requests/s [assumption: far fewer are open at once]. Ruled out: Supabase Realtime
  (anonymous users can't read the tables; would need a new access path the day before).
- **Image:** check-in state, and after check-in Roommate + Room, plus "As of <day time>" (Botswana time), so an
  old copy is recognisable. Supersedes "no room details" in D-040.
- Tests: e2e-rooms (check-in shows up without reload; image QR reads back before/after; image grows with the
  room rows), e2e-checkin, unit 19/19. **Decided by:** user (what), agent (mechanism).

### D-043 · 2026-12-16 · Instant check-in on the participant's pass, with a buzz
- **User:** the participant should feel the check-in as instant, with the vibration the desk has.
- **What** [agent design]: migration `20261216202238_pass_instant_checkin.sql`: a trigger on `checked_in` sends a
  Realtime Broadcast (`realtime.send`, public topic `pass:<pass token>`, payload only `checked_in`) when someone
  is checked in or undone; a failing broadcast never blocks the check-in (checked locally with a broken
  realtime.send in a rolled-back transaction). The pass page listens on its topic and reloads its data at once;
  the 4 s / 10 s / 60 s checks stay as a fallback. On check-in: 150 ms buzz (same as the desk) + green pulse.
- **Limits:** iPhone browsers don't support vibration (MDN Navigator.vibrate); Android Chrome buzzes only after
  the person has touched the page once. The green pulse works everywhere.
- **Ruled out:** faster polling only (1–2 s × all open passes = more load, still not instant).
- **Applied to live 2026-12-16 (user-approved)** as `20261216202238`. Live check: an anonymous listener on a
  dummy topic (`pass:zz-test-topic-not-a-pass`) received a test message sent with realtime.send.
- **Order:** database first (done), then the page. Before the page deploys, nothing listens (harmless).
- Tests: e2e-rooms (pass shows check-in ~25 ms after the desk, broadcast frame seen, one 150 ms buzz),
  e2e-checkin, DB 44/44, unit 19/19. **Decided by:** user (what), agent (mechanism).

## D-044 Volunteers: room pairs read only; update phone + emergency contact; confirm gender (2026-12-17)
- **Decision (user):** volunteers can see the Room pairs page with locations (read only, no print); at the
  check-in card they can update phone and emergency contact (name, phone, relationship) and confirm the
  recorded gender. Email, name, gender itself, allergies and unit stay organiser-only.
- **Mechanism [agent proposal]:** `public.room_list()` (staff, verified people only; no date of birth, phone or
  email) feeds the read-only page; the room tables stay organiser-only. `public.update_contact(id, changes)`
  (staff) accepts only phone, emergency_name, emergency_phone, relationship and `gender_confirmed = true`
  (needs a recorded gender); anything else is refused in the database, not just hidden in the page. The
  check-in card now shows gender and whether it is confirmed.
- **Ruled out (user):** volunteers editing email; volunteers changing gender (only confirming); printing.
- **Applied to live 2026-12-17 (user-approved)** as `20261217034017`; anon cannot run either function. Pages deploy after it (the volunteer Room pairs page needs `room_list`).
- Tests: DB 49/49 (5 new), e2e-rooms (volunteer read-only page + update details), e2e-checkin, unit 19/19.
  **Decided by:** user (what), agent (mechanism).
