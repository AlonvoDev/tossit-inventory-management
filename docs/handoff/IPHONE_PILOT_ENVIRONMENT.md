# Isolated TossIt iPhone pilot

Pilot Firebase project `tossit-iphone-pilot` (Spark/no billing). It has a separate Web app and a private-by-default Firestore database. Use only synthetic data. Do not copy users, products, photos, credentials, or data from production. Neon uses a separate free project and branch. This setup is not a live rollout.

## Build and deploy

- Use `npm run build -- --mode pilot` with the variables in `.env.pilot.example`. Get the web SDK configuration from the pilot app only. Pilot mode refuses the wrong Firebase API key (Auth routes by key), wrong app ID, wrong Neon branch or slug, an emulator toggle, or a disabled date policy. Analytics is disabled in this build.
- Build Neon via `npm run build:neon`; deploy the generated ZIP only to the pilot branch, slug `tossitpilotapi`. Set `TOSSIT_PILOT_ONLY=true` and `TOSSIT_FIREBASE_PROJECT_ID=tossit-iphone-pilot`. Use a dedicated service account scoped to that Firebase project (Firebase Authentication Admin and Cloud Datastore User); install its JSON as a write-only Neon secret, never in Git or chat. Set `TOSSIT_ALLOWED_ORIGINS` to the verified pilot Hosting origin only. No VAPID keys, notification schedule, storage or billing.
- Use authenticated Firebase CLI access scoped in usage to the pilot, and deploy only with `firebase deploy --only firestore,hosting --project tossit-iphone-pilot --config firebase.pilot.json`. Do not enable Cloud Functions in Firebase or upgrade the plan. The configuration pins the Hosting site and deploys the tracked rules/indexes.
- Seed a synthetic staff user, business, and catalog item in the pilot only. Verify the site uses the pilot Firebase project and API origin. Exercise login and a real authenticated dated write in the test business before handing it to the iPhone.
- The user-facing pilot is not ready until Hosting and the authenticated Neon writer are both verified. Perform the actual iPhone/Home Screen gate in [PILOT.md](../PILOT.md), without enabling the production date flag.
