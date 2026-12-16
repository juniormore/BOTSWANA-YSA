# Open questions

Resolve in order of ID unless the user chooses otherwise. Once resolved, move the answer to
`docs/decisions/DECISIONS.md`.

_Cleaned up 2026-12-14 (night). Resolved earlier and recorded elsewhere: Q-001 (D-005), Q-002a/b/d (D-006,
migration 20261213155212, D-021), Q-003 (D-007), Q-004 (D-003), Q-008 (replaced by the staff app, D-012/D-018),
Q-009a/c (D-014, D-017, D-020, D-024), Q-009b (D-021: registration closed), Q-011a push (fork works),
Q-011b deploy (from WSL), Q-012 (D-017), Q-013a (D-022), Q-014 (6 pairs merged, session log 2026-12-14),
Q-015 (staff accounts page + create-staff function, live), Q-016–Q-018 (D-025–D-028), pass emails (209 sent)._

## Before / during the conference (17–21 Dec)

### Q-019 · Redesign follow-up (D-029, live since 2026-12-14 night)
a) DONE 2026-12-15 (user, iPhone + Safari on live): camera scan (test QR → "no registration found"),
   search "A014", real check-ins of 4 people by scan, all undone (live: 0 checked in afterwards).
   Pass pages: user opened a few real passes, OK.
b) DONE 2026-12-15: PR #2 merged into the fork's `main`; `main` now holds everything that is live.
c) User's opinion of the new look not given yet.

### Q-017 · People added from the verified list
a) 2026-12-15: A014 set to Female (not confirmed). NOT in a room, and A011 (Female) dropped out of hers
   (gender change removes from room, D-028): 228 of 230 in rooms. Organiser adds both on Room pairs
   (could share). 4 verified people still have gender not confirmed.
b) No photos for the 20 added people (tags show initials). Capture at the desk? [agent question]
c) Spelling "Caiphus" (user) vs "Caphus" (PDF); "Pitlagano" (user) vs "Pitagano" (PDF): used the user's.

### Q-018a · Confirm the room-pairing reading in D-027 (different ward/stake, age within 3 years).

### Q-010d · The user has no organiser account of their own
The 3 staff accounts are the original organisers; none uses the user's address. Add via Staff accounts page.

### Q-022 · Photo copies: DONE 2026-12-15 (181 of 181 verified with a photo; HEIC done in Safari; photos the
right way up, user checked). Commit bffe750 deployed (live = branch, 48 files checked).

### Q-020 · Pass emails: 21 verified people got no email
20 have no email address (probably people added from the list [assumption]), 1 has a badly formatted address.
The desk finds them by name. Bounces from the 209 sent arrive in the user's Gmail.

### Q-012 (rest) · Who sorts the "Check unit" tags; tag size vs badge holders (Q-010e): someone else decides.

### Q-023 · Corrected emails re-sent: DONE 2026-12-15 (D-034). Earlier corrections not re-queued.

### Q-024 · Room on the pass (D-038), 2026-12-16
a) Apply migration `20261216120000_room_on_pass.sql` to live: needs the user's go-ahead. Then merge → deploy.
b) How participants learn about it (user: "don't know an easy way"). Options given: reopen the pass link
   they already have; the check-in desk card also shows room + roommate (not built; covers the 21 without a
   pass email, Q-020); printed list at the hotel. User to choose.
c) Room locations: who types them, and when (hotel gives rooms on arrival? [assumption]).
d) Pairs are not final (Q-017a: 2 without a room; gender not confirmed for some). A change after someone
   checks in changes what their pass shows: organisers should tell that person.

## Security / housekeeping (after the event unless urgent)

### Q-002 · Remaining findings
c) Organiser read on `payment-proofs` / `bishop-endorsements` buckets: covered by D-012 [assumption: not
   re-tested in the browser].
e) `rls_auto_enable()` callable over the API (draft `20261213190000_revoke_rls_auto_enable_execute.sql`, not
   applied); leaked-password protection off.

### Q-011c · The Cloudflare token saved on the Default cloud environment reaches BOTH accounts (the author's too)
Replace with one scoped to the user's account, or delete it (deploys happen from WSL).
Cloud deploy still fails (proxy vs asset-upload token), re-tried 2026-12-15: 401 on assets/upload, live
unchanged. Deploy from WSL, or set up a GitHub Actions deploy (user's choice).

### Q-005 · Which registration flow is real: the web app or the Google Form? (Low priority: registration closed.)

### Q-006 · Data quality
a) UNIQUE constraint is on the unused `reg_number`, not `registration_number`.
b) 8 unused duplicate columns (see `supabase/snapshots/public-schema.sql`).

### Q-007 · Housekeeping
a) Public site (`public/`, author's Worker): supabase-js `@2` floats; `admin.html` ~2,200 lines inline.
b) Mixed line endings; lint/format tooling.
c) PR of the whole staff app back to the author's repo (`allenmothibedi46-art/BOTSWANA-YSA`) when done.
