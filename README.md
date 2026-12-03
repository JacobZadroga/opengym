# openGym on OpenAI Sites

Private workout tracking using ChatGPT authentication and Cloudflare D1. The original openGym React interface and sync stamps are retained. D1 state is isolated by authenticated Site user, with atomic revision guards to prevent concurrent overwrites.

ChatGPT replaces passkeys/account management and native app pairing. Coach, push reminders, and custom media uploads are unavailable. Exercise demonstrations are proxied from the fork's GitHub catalogue.

Source: DuarteSantos8/openGym, fork JacobZadroga/opengym, under AGPL-3.0. License and notices: source-opengym/LICENSE and source-opengym/NOTICE.md.

Install root dependencies with the Sites installer. Build automatically installs frontend dependencies if absent. Test: `node --test lib/gym-api.test.mjs`. Build with the Sites build helper. Database schema and migrations are in db/ and drizzle/. No credentials or workout data are in the repository.

## ChatGPT plan JSON import

Plan → Import JSON opens a paste-and-preview importer. The Sample & ChatGPT prompt tab documents version 1, includes copyable sample JSON and prompt text, and supplies a catalogue lookup for exact exercise names/IDs. Parsing rejects unknown exercises/fields, invalid prescriptions and broken schedule references before any store update. Imports add routines through the original stamped store and D1 sync path. Weekly schedule replacement is opt-in and switches to fixed-week mode; workout history and existing routines are preserved.

Importer regression checks: `npm --prefix source-opengym/frontend test -- src/lib/plan-json.test.js src/lib/plan-share.test.js`.

## Resting heart rate

Stats → Resting heart rate provides one manual reading per date (bpm), optional notes, editing/deletion, a 7-calendar-day average, and 30/90/all-time charts. The `restingHeartRate` state list is included in existing backup/export and D1 synchronization. Both client and API sync rules include dated-entry merges, edit clocks, removal records, and resets. Cached clients that omit this new field cannot implicitly erase it. There is no automatic watch or Apple Health ingestion.

The owner-private Site accepts missing resting-heart-rate dates at `POST /api/resting-heart-rate/import`. The caller must use Sites service access and a dedicated `Authorization: Bearer` import key. Configure the Worker secret `RHR_IMPORT_GRANT` with the existing profile's `uid` and the lowercase SHA-256 digest (`sha256`) of the key; optional `expires` is Unix milliseconds. Disable the route by removing the secret and republishing the runtime configuration. This does not grant access to any other profile or API. The body is `{entries:[{d:"YYYY-MM-DD",bpm:60}],dryRun:true}`; omit `dryRun` to append. Dry runs validate without changing data. Existing dated readings are never overwritten. The uploader must not expose secrets or readings in commands, output, or logs.

## Read-only workout history

`GET /api/workout-history` returns the existing profile's logged workout dates, exercise names, duration and sets, and the weight unit. Queries support inclusive `from` / `to` (YYYY-MM-DD), `exercise` (name or ID), `limit` (1–25, default 10), and `offset` (use returned `nextOffset`). Output intentionally excludes other profile fields, including notes, media, bodyweight, and heart-rate readings. It makes no database writes and is not cached. Use a bounded time range and check `detailsTruncated` for unusually large workouts.

Access requires the owner-private Sites boundary and a separate bearer key. Configure `WORKOUT_READ_GRANT` with the existing profile's `uid` and the SHA-256 digest (`sha256`) of the read key, optionally `expires` as Unix milliseconds. The key is scoped to this route and is different from the import key. Remove the grant and republish to revoke read access; this does not affect heart-rate sync.


## One-off workout scheduling

The Site's ChatGPT tool `schedule_one_off_workout` saves a routine from catalogue
IDs with prescribed sets, reps (or duration), optional load and rest, and pins it
to one local calendar date. The pin appears in the normal Home schedule and
leaves recurring weekdays, training rotation and other dates unchanged. The app
treats the pin as that day's workout instead of combining it with the usual
workout. An occupied date is never replaced unless `replaceDate` is explicitly
true. `dryRun` checks the same validation and conflicts without saving anything.

Owner-only service callers can use `POST /api/workout-schedule` with the same
JSON arguments and response flags. This requires both Sites service access and
a separate scheduling bearer key. Store only the SHA-256 digest of that key as
`WORKOUT_SCHEDULE_DIGEST`; the existing `WORKOUT_READ_GRANT` supplies only the
owner profile ID to this route, not schedule authorization. Remove the schedule
digest and republish to revoke the fallback without affecting read access.
