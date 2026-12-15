<!-- Draft for the PR from juniormore/BOTSWANA-YSA main into allenmothibedi46-art/BOTSWANA-YSA main.
     Paste the title into the title box and everything below the line into the description. Edit freely. -->

**Title:** For your reference: the conference staff app (check-in, passes, rooms, name tags)

---

## Summary

Since you started this project, I wanted you to be able to see what was built on top of it for the conference. **This is for visibility only: there's no need to merge it or act on it.** Everything here is already live and in use by the organisers, and it is maintained in my fork (`juniormore/BOTSWANA-YSA`).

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

## If you do decide to merge

You don't need to. If you do:
1. **Supabase:** if your repo applies migrations to Supabase automatically, check first. The 11 migration files are already on the live database.
2. **Deploy workflow:** in your repo it has no Cloudflare token, so it will show a failed run (red ✗) but can't deploy anything. You can delete the file.

No keys or real personal data are in this PR. Test data and passwords are fake.

Questions welcome. Happy to walk you through any of it.
