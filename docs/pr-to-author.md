<!-- Draft for the PR from juniormore/BOTSWANA-YSA main into allenmothibedi46-art/BOTSWANA-YSA main.
     Paste the title into the title box and everything below the line into the description. Edit freely. -->

**Title:** Staff app for the conference: check-in, passes, rooms, name tags (all already live)

---

## Summary

This brings everything we built and ran for the conference into your repo. **All of it is already live and in use by the organisers.** Merging changes nothing on the live site or in the database. It only puts the code and the record of what was done in one place.

**Your public registration site (`public/`) is not touched.**

## What's in it

**Staff site** (`staff/public/`, served as the Cloudflare Worker `ysa-staff`)
- **Check-in desk:** QR scan, search by name or short YSA number (for example `A014`), undo.
- **Pass pages and pass emails:** one page per attendee with their QR code, and a send-pass-emails button. A pass email is sent again automatically when someone's email address is corrected.
- **Lists:** verified attendees, people added by organisers, room pairs.
- **Printing:** name tags with photo, conference logo and a Johannesburg Temple strip. Two sizes: 100 × 140 mm or A6.
- **Staff accounts:** roles and sign-in.
- **Redesign:** a new look with Botswana flag colours and the conference logo, plus speed fixes from a stress test.

**Database** (`supabase/migrations/`, 11 files)
- **Already applied to the live project.** The file names match the live migration history.
- Includes:
  - registration closed;
  - a backup of removed registrations;
  - staff list;
  - verified attendees;
  - pass email tracking;
  - room pairs;
  - people added by organisers;
  - short-number search;
  - small photo copies (originals kept);
  - re-sending the pass after an email change.

**Edge functions** (`supabase/functions/`): `send-passes` (sends through Gmail SMTP) and `create-staff`.

**Tests:** `staff/tests/` (browser and unit tests) and `supabase/tests/` (database tests). They run against a local Supabase with fake data only.

**Deploy:** `.github/workflows/deploy-staff.yml` deploys the staff site after a manual approval in GitHub.

**Docs:** `docs/decisions/DECISIONS.md` D-018 to D-037 explains each decision and what was ruled out. `docs/memory/` holds the open questions and the session log.

## What to check

1. **Supabase GitHub integration:** do you have Supabase set to apply migrations automatically from this repo? If so, check before merging that it won't try to re-run the 11 files. They are already on live.
2. **Deploy workflow:** in your repo it has no Cloudflare token, so a merge that touches `staff/` will show a failed run (red ✗) but can't deploy anything. Keep it (and add your own token and approval step), or delete the file.
3. **No secrets:** no keys are in the repo. The staff site's `config.js`, which holds the Supabase URL and publishable key, is git-ignored. Test passwords in `tests/` are fake. Please do a quick scan yourself too.
4. **Source of truth:** let's agree which repo we work from after this merge, so the two don't drift apart.
5. **Temple image:** the image in `staff/public/img/temple-johannesburg.jpg` comes from the Church's temple page. It is used for a Church calling. Sources and terms are in `staff/public/img/README.md`.

Happy to walk you through any part of it.
