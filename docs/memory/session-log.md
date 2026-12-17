# Session log

### 2026-12-13 · Repo standardization
- Read the code. The "hardcoded keys" are Supabase publishable keys (public by design); moved them
  to git-ignored `config.js` + shared `supabase-client.js` (D-002).
- Fixed: stray ```` ```html ```` fence at the top/bottom of `admin.html`; leftover code rendered as
  text at the bottom of `index.html`.
- Moved the Apps Script to `scripts/google-forms/`; added `.gitignore`, `.editorconfig`, CLAUDE.md,
  memory docs.
- Couldn't inspect RLS: the Supabase project isn't in the user's account (Q-001, Q-002).
- Next: user answers Q-002/Q-003 (with the original author), then feature list.

### 2026-12-13 (later) · Tooling and Cloudflare layout
- User: registration is closed, live site is on Cloudflare (not deployed from this repo), next goal
  is check-in. User is a Developer in the "YSA Conference Registration" Supabase org.
- Installed nvm + Node 26 LTS + pnpm 12 in WSL; Supabase CLI 3.6 and Wrangler 4.173 as devDependencies.
- Moved site into `public/`; `pnpm dev` (Wrangler) serves it on :8788, all pages 200.
- Decided: stay static on Cloudflare Pages (D-003); tooling (D-004).
- Next: user logs in to Supabase CLI / reconnects connector and Wrangler; then pull schema, check
  RLS (Q-002), then check-in ideas.

### 2026-12-13 (evening) · Supabase review (read-only)
- Linked CLI to aqgwttwucetkpzceuitx; remote switched to SSH. The GitHub repo is PUBLIC.
- 223 registrations, 3 auth users, ~800 files in 3 private buckets; `checked_in` columns exist, 0 used.
- Findings in Q-002 (sign-ups on = anyone can read all registrations) and Q-006.
- Drafted migration to remove anon photo reads (not applied). Snapshots in `supabase/snapshots/`.
- Next: user/org admin disables sign-ups; approve the migration; then check-in design.

### 2026-12-13 (night) · First production change
- User has Supabase org admin; the connector now sees the project.
- Applied migration 20261213155212 (drop anon read on profile photos), user-approved. Verified.
- Public sign-ups still ON. Next: user turns them off, then check-in design.
- Disabled public sign-ups (D-006), verified. Next: Cloudflare setup, then check-in design.
- Installed the Cloudflare Claude Code plugin (skills + MCP); user skipped the optional cf CLI.
- Live site = Worker `ysaconference` in the author's Cloudflare account, last changed 2026-10-13 (Q-003).
- Compared the live site with the WhatsApp copy: they differ; live also has /checkin. Reset `public/`
  to the live files (D-007), added `wrangler.jsonc` for the Worker. Check-in page issues in Q-008.

### 2026-12-13 (late) · Check-in planning
- User's check-in ideas: emailed QR passes (rooms later), Canva tags with automated data.
- Decisions D-008 (scope), D-009 (new Worker in user's account for staff + pass pages), D-010 (Gmail SMTP
  via Edge Function). Plan with dates in `docs/plan/checkin-plan.md`. Open details in Q-009.
- Next: user confirms plan + answers Q-009a/b; then build staff access + tag print page first.
- User: send from their own Gmail (D-011). Security rules for the build added to the plan.
- **Handoff for the next session:** start with `docs/plan/checkin-plan.md` and Q-009 (tag size, close
  registration, duplicates, volunteer count). First build step: migration for `staff` + `pass_token` +
  check-in/pass functions, tested locally; then the tag print page (tags due Mon evening).
- User is designing the tag in Canva now and moving the work to a cloud session.
- **Cloud session setup:** (1) merge PR #2 or check out `docs/checkin-plan`; (2) `public/config.js` is
  git-ignored: recreate it from `public/config.example.js` with the URL and publishable key (Supabase
  connector `get_publishable_keys` for project aqgwttwucetkpzceuitx); (3) the Supabase CLI login is
  local to WSL: use the Supabase connector, or `supabase login` again; (4) Docker: start `dockerd` in
  the background for the local Supabase stack used to test RLS (as in permit-tracker).

### 2026-12-13 (cloud session) · Staff access migration
- Cloud env set up: `pnpm install`, `dockerd`, local Supabase stack, `public/config.js` recreated (git-ignored).
- User: database first, then tags; roles OK; duplicates cleaned up later; asked the agent to design the
  tag (example image didn't arrive).
- Wrote baseline migration (D-013) + staff/pass/check-in migration (D-012) + `supabase/tests/` (12 pass).
- Not applied to live. Next: user answers Q-010 and re-sends the tag example; then apply, then tag page.
- User sent a tag example (Canva demo). Built `staff/` app: sign-in page + tag print page (D-014, D-015).
  Tested locally with fake data: 9/9 QR codes decode, long and ALL-CAPS names fit. Not deployed.
- Next: user approves applying the migration + organiser roles; confirm tag size vs badge holders;
  deploy staff app to the user's Cloudflare account (needs approval); print by Tue 15 Dec.
- User approved: apply migration, push, deploy. Migration applied + verified (D-016). Push blocked
  (no Claude GitHub App on the repo) and cloud deploy blocked (proxy vs asset upload token): Q-011.
  Handed the user a git bundle to pull in WSL and deploy from there.
- User fetched the bundle in WSL, deployed the staff app (https://ysa-staff.jmoremong.workers.dev) and
  pushed the branch. Live checks OK. Next: user signs in as organiser and checks 225 tags; size vs
  badge holders; invite own account; then pass page + scanner (Tue 15 Dec).
- Check-in flow confirmed (tags handed out at check-in). Tag v2: unit band + help line, QR removed,
  grouped by unit (D-017). Next: deploy tag v2 from WSL; build pass page + scanner (dup warning).
- User: sort within a unit by branch/ward, then surname (done). Help line unknown. User stopping for
  the night; asked how to push when away from the computer: options in Q-011 (owner installs the Claude
  GitHub App, or a fork in the user's account; Cloudflare deploy from GitHub to check).

## 2026-12-13 (evening): accidental revert
- On GitHub, PR #3 merged the staff app branch into main at 21:05; PR #4 reverted it at 21:07, and the
  branch was deleted. The live DB and deployed staff app were not affected (repo files only).
- User chose to restore. Branch `restore/staff-app` reverts the revert (`78b093f`); its files are
  identical to the original branch tip `a330994`. Next: push and open a PR (needs the user's go-ahead).

## 2026-12-14 (cloud session) · Cloud environment set up
- Repo is now the user's fork `juniormore/BOTSWANA-YSA` (parent: allenmothibedi46-art); GitHub push
  access from the cloud session works (dry-run OK). Resolves the push part of Q-011a/d.
- Set up by hand: `pnpm install --frozen-lockfile`, `dockerd` in the background, `pnpm exec supabase start`
  (all 4 migrations apply locally), `public/config.js` + `staff/public/config.js` from the examples with
  the live URL + publishable key (git-ignored). Tests: `pnpm test` 5/5, `pnpm test:db` 12/12.
- User chose: keep the Default environment, no saved setup script (redo the steps above each session).
- Note: after a worker restart, Docker stops; rerun `dockerd` and `supabase start`.
- Built pass page + check-in page (D-018) and the draft duplicate-guard migration (not applied).
  Read-only live count: 227 registrations. Next: user reviews, approves migration (Q-013a), deploys from WSL,
  tests the camera on real phones.
- User approved: 3 fake rows added to LIVE for a phone test (YSA-TEST-0001..0003, stake "TEST",
  0002/0003 share a name). **Delete them before tags are printed** (user approval needed for the delete).
- Android phone test OK (user deployed the branch from WSL via the fork remote). Changes from feedback
  in D-019. Next: user redeploys + retests; confirm the search-tap rule; delete the 3 live TEST rows.
- User retested on Android: all good; keep the tap for search (D-019 confirmed). The 3 live TEST rows were
  deleted (user-approved with the insert); live back to 227 rows, 0 checked in.
- Tags updated (D-020). Registration closed on live (D-021). Duplicate guard skipped (D-022). Emails from the
  conference Gmail (D-023), waiting for the app password. Next: duplicates (Q-014), staff page (Q-015), emails.

## 2026-12-14 (later)
- Checked: no confirmation emails were sent at registration (no mail code, no Edge Functions on live).
- DB tests 17/17 after backup table switched to JSON; pass-email work committed (not live).
- New backlog from the user: send from own email (Q-016), verified-attendee list + organiser toggle (Q-017),
  room pairs printout (Q-018). Email wording shown to the user for review.
- Built (local only, not live): verified switch (migration 20261214215000, Verified attendees page, check-in
  card), pass emails/tags/check-in limited to verified people, room pairs (migration 20261214230000, Room
  pairs page with swap/move/print, pairing.js). Tests: unit 19, DB 22, 4 browser tests all pass.
- Next: user sends the verified list; then approvals for live (migrations, merge, functions, secrets).
- Verified list matched (scratchpad only, no names committed). Built: add/edit person page, gender-confirmed
  flag shown on rooms page and check-in card (migration 20261214240000). Tests: unit 19, DB 25, browser 4.
- LIVE (user-approved 2026-12-14): 6 migrations applied (files renamed to live versions 20261214192559…193303);
  verified list loaded (216 registrations ticked, 2 names corrected, 20 people added with gender unconfirmed);
  6 duplicate pairs merged (backups in private.removed_registrations): 241 people, 230 verified.
  Functions create-staff and send-passes deployed. GMAIL_USER secret NOT set yet (Supabase's key form paused):
  user sets it in the dashboard. Security advisor: nothing new; old items rls_auto_enable + leaked-password
  protection still open (Q-011e).
- Next: user sets GMAIL_USER, deploys staff site from WSL, sends a test email to themselves.
- User set GMAIL_USER and deployed the staff site, but from their WSL's local `phone-test` branch: the live
  staff site may be OLD code. First thing next session: confirm the deploy came from commit f9cf4d3 or later
  (branch claude/confident-bohr-1mlaou); redeploy if not. Then: test email to self, then batches.
- Still open: photos for the 20 added people (Q-017b); spellings Caiphus/Pitlagano (Q-017c); pairing rule
  check (Q-018a); iPhone test (Wed); rooms printout; rls_auto_enable + leaked-password protection; PR to the
  author's repo when done.

## 2026-12-14 (night, cloud session) · Deploy check
- Live staff site (ysa-staff.jmoremong.workers.dev) checked file by file against `staff/public` at
  `main` (ee7af50): all HTML, JS and CSS identical. The handoff worry (old `phone-test` deploy) is cleared.
- Live DB (read-only): 241 people, 230 verified, 0 emails sent, 0 checked in, 20 gender unconfirmed,
  229 people in room pairs, 3 staff.
- Next: test pass email to the user's own address, then the batches.
- Pushed `claude/pensive-davinci-ntxoco` (user-approved). User: send all pass emails in one batch run.
- Room pairs 229 vs 230 verified: the missing person is YSA-2026-A014 (added by organisers, gender empty,
  not confirmed). Organiser sets the gender on the person page, then adds them on Room pairs.
- Test email: can't be sent by the agent (send-passes needs a signed-in organiser). The user sends it from
  the Emails page. None of the 3 staff accounts uses the user's Hotmail address (Q-010d still open).
- User's test email OK: sender "YSA Conference 2026", inbox (not spam), wording fine, fake pass link
  shows "not found" as expected.
- Pre-send check (read-only): of 230 verified, 209 will get an email; 20 have no email (probably the people
  added by organisers [assumption]) and 1 has a badly formatted address. The batch skips these 21. 8 addresses
  are shared by more than one person (each person gets their own email).
- User sent the pass emails: live shows 209 sent, 0 failed, 0 left (20:38–20:41 UTC). Bounces would arrive
  in the user's Gmail inbox.
- Redesign of the staff app + pass page (D-029), on branch `claude/pensive-davinci-ntxoco`, NOT deployed.
  Fixed along the way: sideways scrolling on phones (verify, emails, check-in), sticky search bar covering
  list rows, empty-form flash on Edit details. Tests: unit 19/19, browser 4/4 (local stack, fake data).
- Next: user reviews screenshots; if happy, deploys from WSL (`pnpm run deploy:staff` from this branch)
  and checks on a real phone (iPhone too) before Thursday.
- User deployed the redesign from WSL: live staff site matches branch commit 0f285b8 (checked file by file).
  In WSL `origin` is the author's repo, so `git fetch origin <branch>` failed; fetch the fork by URL instead.
- Saved this session's tools into the repo: `staff/tools/gen-pages.mjs` (page shells) and
  `staff/tests/screenshots.mjs` (screenshots + phone overflow check). Cleaned up `open-questions.md`.

### HANDOVER (2026-12-14 night) · read this first
- **Live:** 241 people, 230 verified, 209 pass emails sent (0 failed), 0 checked in, 229 in room pairs
  (missing: YSA-2026-A014, no gender), 11 verified with gender not confirmed, 3 staff accounts.
  Registration closed. Redesigned staff app live. Conference Thu 17 – Mon 21 Dec.
- **Branch:** `claude/pensive-davinci-ntxoco` holds the redesign + docs; NOT merged into the fork's `main`
  (PR needs the user's go-ahead, Q-019b).
- **Next:** user's real-phone checks (Q-019a, iPhone camera!), user's verdict on the look, A014's gender
  (Q-017a), then on Thu: check-in support. Open items in `open-questions.md`.
- **Cloud session setup** (not saved in the environment): `pnpm install --frozen-lockfile`; run `dockerd` in
  the background; `pnpm exec supabase start`; recreate git-ignored `public/config.js` and
  `staff/public/config.js` from the examples (live URL + publishable key via the Supabase connector).
  Function tests need `pnpm exec supabase functions serve --env-file <file>` (see `staff/tests/e2e-emails.mjs`).
  Tests: `pnpm test` (19), `pnpm test:db`, `node staff/tests/e2e-{checkin,rooms,staff,emails}.mjs`.

### 2026-12-15 (overnight) · Stress test of the staff app (D-030)
- Local stack, fake data only (250 people, ~180 MB photos), simulated venue wifi. No live changes, no deploy.
  Read-only live checks: photo sizes (297 files, 192 MB), plan = free (no image resizing).
- Fixed: check-in desk 2.2 → 1.1 s (QR decoder loaded later), other pages ~20% faster, tag photos reopen
  from cache, busy/double-tap guards on all actions, undo double confirm. Tests: unit 19/19, browser 4/4,
  screenshots: no phone overflow. My first baseline overstated the gain (test server difference); numbers
  in the report are like-for-like.
- Drafted (not applied): search by part of a YSA number + double spaces (Q-013c). New: Q-021 photo size.
- Next: user reviews, then deploys from WSL (`pnpm run deploy:staff`) and decides Q-013c / Q-021.
- User answered: volunteers will type short numbers; resize photos but keep originals. Built D-031:
  two migrations (search, thumbs/ add-only rule) + Name tags "Make small copies" + check-in card uses copies.
  Tests: DB 31/31 (6 new), unit 19/19, browser checkin/rooms/screenshots pass. Not applied on live yet (Q-022).
- User said "Yes, apply the database changes": applied `staff_find_partial_number` (20261215033426) and
  `profile_photo_thumbs` (20261215033435) to live; files renamed to the live versions. Checked read-only:
  A014/a014/full number → 1 hit (A014); "2026" → 0; storage rules = 2 reads + 1 add-only (thumbs/).
  Next: user deploys the staff site from WSL (80bbe29+), makes the copies in Safari (Q-022).
- User deployed (live matches branch) and pressed "Make small copies" on Android: 174 copies, 5.1 MB;
  originals 297 intact; 6 HEIC + 1 WebP left (Q-022). Fixed: tags filter box overflowed phones by 15 px;
  phone screenshots now include Name tags.
- User tested on a real iPhone (Safari, live): scan of a test QR, search "A014", 4 real check-ins by scan,
  all undone (live 0 checked in). Copies made in Safari: 181/181 incl. HEIC; photos the right way up.
- User: opened real passes (OK), set A014 Female (to be verified), deployed bffe750 (verified 48/48 files),
  asked for the PR into the fork's main. Live: 228/230 in rooms (A011 + A014 out).
- User report: Pass emails send "nothing happens" then late confirm. Logs: server fast (~0.2 s), 2 emails sent
  05:48–05:49 UTC to 2 different people (no duplicates). Cause: press before page ready reloaded the page.
  Fixed (D-032) + regression test in e2e-emails. All tests pass. Needs deploy.
- Tried cloud deploy of 0059afd (user approved): asset upload 401 via proxy again; live unchanged (checked).
- User: organisers will keep correcting emails over the next days (so re-send after an email change is still
  open, see Q-023). Chose deploy via GitHub Actions (D-033). Workflow pushed; user must add environment,
  token secret and themselves as reviewer, then re-run the job and approve.
- User deployed 96f205b via GitHub Actions (D-033); live role.js/ui.js/emails.js match. Applied D-034 to live
  (user-approved): email change re-queues pass email. Live after: 211 sent, 0 waiting. Next: organisers
  correct emails, then press Send pass emails.
- Tag redesign D-035 (logo, Johannesburg temple strip, size switch 100×140 / A6). Proof rendered with fake data;
  4 tags per A4 at both sizes. Pushed: deploy waits for the user's approval in GitHub. Logo elsewhere
  (pass page, email, staff site) still to do.
- Tags D-035 deployed (user approved); organisers test-printing. Logo on pass page + staff site (D-036) pushed,
  deploy waits for approval. Pass email logo not done (not asked).
- 2026-12-15: D-036 deployed (user approved). Verified live: pass page, base/index/pass CSS and both logo images match commit 0f5663c; deploy check run "success". Next: user checks logo sharpness on a real phone pass and the 60 px sidebar badge; organisers report tag test print size.
- 2026-12-15: User confirmed logo on live is fine; merged PR #2. D-037: deploy on merge to `main` (workflow
  trigger changed on a new PR); merged branch `claude/confident-bohr-1mlaou` to be deleted by the user (proxy blocks branch delete).

### 2026-12-16 · Roommate + room location on the pass (D-038)
- `claude/confident-bohr-1mlaou` no longer on GitHub (merged into `main`, deleted); worked from `main` 86ca801.
- User chose the rules (see D-038). Built migration + Room pairs location box + pass "Your room" box + tests,
  local stack and fake data only. Nothing applied to live, nothing deployed.
- User asked how participants could easily get room info: options listed (Q-024b), user to choose.
- Next: user approves applying the migration to live (Q-024a), then PR → merge → automatic deploy (D-037).
- User chose options 1 + 2; answered room timing (hotel list morning of 17 Dec, organisers type before ~13:00).
  Applied the pass migration to live (user-approved, 20261216190929), verified read-only. Built the room line on
  the check-in card (migration 20261216191713, not applied). Tests: DB 44/44, e2e rooms + checkin OK.
- Next: user approves the card migration + a PR into `main` so the staff site deploys before 17 Dec morning.
- User skipped check-in emails (D-039); card migration applied (20261216191713); PR opened. User idea: download button on the pass (Q-024d).
- Built 'Save QR as image' on the pass (D-040), local branch claude/pass-save-image (on top of PR #4). Watching PR #4.
- 2026-12-16 19:21 UTC: user merged PR #4; deploy run waiting for the user's approval in GitHub (staff-production).
- PR #4 deployed (user approved); live matches 7567a52 (8 files). PR #5 (save image) merged 19:28 UTC; its deploy waits for approval.
- Pass page tightened (D-041) on local branch claude/pass-tighten; waiting for PR #6 (memory) before pushing.
- 2026-12-16 evening: PR #6 merged + deployed (pass tightened, live checked). Author-PR branch left until after the conference (user). Built D-042 (live pass updates, press-and-hold save, room in image).
- 2026-12-16 20:08 UTC: PR #7 deployed (user approved); live matches 9b499d8 (7 files). Real-phone checks of D-042 still to do (press and hold, live update, offline scan).
- D-043 instant check-in: migration applied to live (20261216202238), live broadcast tested on a dummy topic. PR #8 had already merged, so the page change goes in a new PR.
- 2026-12-16 20:26 UTC: PR #9 deployed (user approved); live matches d36ee16 (6 files). Real-phone checks of D-042/D-043 still to do.
- 2026-12-17: Built D-044 (volunteers: room pairs read only, update phone/emergency, confirm gender). All tests pass locally. Migration 20261217034017 waits for user approval before live; pages deploy after it.
- 2026-12-17 03:40 UTC: D-044 migration applied to live (20261217034017, user-approved); PR opened for the pages.
- 2026-12-17 03:43 UTC: PR #10 deployed (user approved); live matches ae10f19 (12 files). Forgot password for staff discussed (built-in Supabase email only reaches team members); user dropped it for now.
