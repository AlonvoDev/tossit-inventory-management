# Isolated TossIt pilot deployed — 2026-12-27

Site: https://tossit-iphone-pilot.web.app

## Device follow-up recorded 2026-12-29

The original deployment record below describes the checks completed on December 27. The owner subsequently reported that one offline opening synchronized once after reconnection in the isolated iPhone environment. On December 28 the owner also supplied a lock-screen screenshot showing a manually triggered TossIt test notification. The screenshot is kept out of the repository for privacy.

These observations apply to the earlier device build. Scheduled delivery at 23:00 and 08:00, VoiceOver and an end-to-end Safari pass on the final portfolio revision remain unverified. The public walkthrough simulates the clock and sends no notifications.

## Scope and artifacts

Alon explicitly approved the pilot-only service account, its two roles, private-key installation in the isolated Neon function, and email/password sign-in on 2026-12-27. The previous automatic approval block is resolved for this named pilot scope. No production deployment or billing activation was included.

- Deployed application source: `4a256ce57bd8a93c076ef200f19c73da901f9bd8` on codex/tossit-core, containing accepted PR #9 plus its acceptance documentation.
- Firebase project / Hosting site: `tossit-iphone-pilot`; web app `1:593768317912:web:9f1c3f36748c31d3b628ad`.
- Hosting version: `sites/tossit-iphone-pilot/versions/767866352a8d679d`.
- Hosting release: `sites/tossit-iphone-pilot/releases/1798364653364000`, released `2026-12-27T09:44:13.364Z`.
- Neon project: `summer-mode-54915273` (tossit-iphone-pilot), branch `br-twilight-darkness-bg1c0xrm`, function `tossitpilotapi`, active deployment **1**, Node24.
- API: `https://br-twilight-darkness-bg1c0xrm-tossitpilotapi.compute.c-9.eu-central-1.aws.neon.tech/`.
- Runtime bundle SHA256: `5f470939b37bacdce84cde2b6d3e607d8282dfc2bbfdf81d2b8581f58c16e2b9`.
- Uploaded ZIP SHA256: `ea7ba90d384f526a5f4315bc5a968fa315cb1d8734890400e5e586d06415edfb`. This is the same built index.mjs in a level-9 ZIP; no code change or credential is embedded in the artifact.

Pilot mode pins Firebase key hash/app ID and the separate Neon endpoint. Dates are enabled; emulators and Analytics are disabled. The function's public config sets `TOSSIT_PILOT_ONLY=true`, the pilot Firebase project and only the pilot web.app CORS origin. `FIREBASE_SERVICE_ACCOUNT_JSON` is a write-only secret. No VAPID, trigger, notification schedule or OCR provider was configured. Custom Neon concurrency is unavailable on this project; no upgrade was requested and the provider default was retained.

## Identity and billing verification

`tossit-pilot-api@tossit-iphone-pilot.iam.gserviceaccount.com` has exactly `roles/firebaseauth.admin` and `roles/datastore.user` on the pilot project. Email/password sign-in is enabled in that project. Cloud Billing API confirms `billingEnabled=false` and no linked billing account. Production service-account roles, Firebase project `tossit-4cc02`, Render settings and main were not changed. Main remains `84522ea9e23256f1044f35a4bcc8bd73ec3ce20b`.

## Remote verification — passed

These checks ran against the deployed Firebase/Neon services with synthetic data, not emulators:

- API `/health` is configured; unsigned write returns 401; foreign Origin returns 403.
- Synthetic bar staff signs in, reads a bar product (200), cannot read kitchen data (403); unsigned Firestore read is denied (403).
- Authenticated dated 250ml opening uses the authoritative writer. Opening date 27.12.2026 with +2 yields last usable date 28.12.2026. Retrying the same payload returns the identical receipt and stored record.
- Real Chromium at 390px: login, one root service worker, six-row bar opening kit, 0.45kg/450g equivalence and separate ml quantity; two selected openings saved offline, survive reload, then sync exactly once after reconnection. The stored item count increases by exactly two.
- Daily discard shows only three expired open batches, all selected; their edits persist as three server-confirmed closures. Fresh inventory is preserved. Dark mode is exercised.
- Outbound app hosts are restricted during the functional smoke test. Google Fonts/auxiliary Google requests were blocked by that harness; they were allowed in the subsequent stable visual capture. No production Firebase/Neon endpoint was used. TLS verification remains enabled, using the execution environment's managed CA in an isolated browser trust store.
- Screenshots in `docs/ui-review/pilot-2026-12-27/` are synthetic remote-pilot captures. Stable captures wait for menu dismissal and dialog opacity rather than capturing a fade transition.

The source's earlier code acceptance remains 675 client / 59 server / 49 rules/API tests, 9 browser tests in each flag mode and four passing CI jobs; this deployment added no application code. Physical iPhone, Safari, Home Screen, real keyboard, VoiceOver and staff-shift pilot: **NOT RUN**.

## Phone setup as of December 27

Three synthetic accounts (admin, bar staff, kitchen staff), 11 catalog products, two editable department morning kits and sample inventory belong only to `pilot-demo-20261227`. Credentials were supplied privately to Alon, never committed here. All example quantities and catalog shelf lives are demo values, not food-safety instructions or the real business catalog.

Three new expired phone examples were prepared after the automated discard test, preserving its audit records instead of reopening closed batches. A fresh example remains for checking that daily discard does not select fresh stock. Use Safari, add to the Home Screen, then follow the device steps in `docs/PILOT.md`: keyboard/decimal entry, inclusive dates, kit selection, airplane mode/cold reopen/reconnect and one replay. Report device/iOS, build and actual results. Do not mark those checks passed from the Chromium viewport.

## Release gate as of December 27

The isolated pilot is deployed and authenticated; its physical-device check is the remaining manual gate. Production activation/main merge is still a separate explicit approval after reviewing those results. Keep the production date flag off. Real image recognition and push delivery remain separate unfinished work.

For a pilot update, deploy only the pinned pilot Hosting site and this Neon branch. Omit environment/secret fields when updating the server artifact to preserve the installed credential. Never copy the runtime key into a Vite variable, file in Git or chat. Retain this Hosting version, deployment ID and source SHA as the initial rollback reference; keep audit records and the durable queue intact.
