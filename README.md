# openGym on OpenAI Sites

Private workout tracking using ChatGPT authentication and Cloudflare D1. The original openGym React interface and sync stamps are retained. D1 state is isolated by authenticated Site user, with atomic revision guards to prevent concurrent overwrites.

ChatGPT replaces passkeys/account management and native app pairing. Coach, push reminders, and custom media uploads are unavailable. Exercise demonstrations are proxied from the fork's GitHub catalogue.

Source: DuarteSantos8/openGym, fork JacobZadroga/opengym, under AGPL-3.0. License and notices: source-opengym/LICENSE and source-opengym/NOTICE.md.

Install root dependencies with the Sites installer. Build automatically installs frontend dependencies if absent. Test: `node --test lib/gym-api.test.mjs`. Build with the Sites build helper. Database schema and migrations are in db/ and drizzle/. No credentials or workout data are in the repository.
