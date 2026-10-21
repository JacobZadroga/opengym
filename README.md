# openGym on OpenAI Sites

Private workout tracking using ChatGPT authentication and Cloudflare D1. The original openGym React interface and sync stamps are retained. D1 state is isolated by authenticated Site user, with atomic revision guards to prevent concurrent overwrites.

ChatGPT replaces passkeys/account management and native app pairing. Coach, push reminders, and custom media uploads are unavailable. Exercise demonstrations are proxied from the fork's GitHub catalogue.

Source: DuarteSantos8/openGym, fork JacobZadroga/opengym, under AGPL-3.0. License and notices: source-opengym/LICENSE and source-opengym/NOTICE.md.

Install root dependencies with the Sites installer. Build automatically installs frontend dependencies if absent. Test: `node --test lib/gym-api.test.mjs`. Build with the Sites build helper. Database schema and migrations are in db/ and drizzle/. No credentials or workout data are in the repository.

## ChatGPT plan JSON import

Plan → Import JSON opens a paste-and-preview importer. The Sample & ChatGPT prompt tab documents version 1, includes copyable sample JSON and prompt text, and supplies a catalogue lookup for exact exercise names/IDs. Parsing rejects unknown exercises/fields, invalid prescriptions and broken schedule references before any store update. Imports add routines through the original stamped store and D1 sync path. Weekly schedule replacement is opt-in and switches to fixed-week mode; workout history and existing routines are preserved.

Importer regression checks: `npm --prefix source-opengym/frontend test -- src/lib/plan-json.test.js src/lib/plan-share.test.js`.
