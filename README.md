# TossIt · Expiry tracking across restaurant shifts

As a bar manager, I saw how easily an opened product could slip through a shift handover. A label on a bottle helps the person standing next to it. The next manager still has to find out what was checked, what was discarded and what remains unresolved.

I built TossIt to turn each recorded opening into a trackable batch. Staff can record a batch during service, even offline. The system checks for expired stock at closing and surfaces outstanding exceptions again in the morning.

## Try a shift in under a minute

[Open the live demo](https://tossit-portfolio-demo.onrender.com/) and choose **התחלת סיור מודרך** for a five-step walkthrough in Hebrew. Tap the highlighted controls or choose **הבא**. Try changing the discarded amount, then go back and choose **נגמר** to compare the morning totals.

<p align="center">
  <img width="31%" src="docs/images/evening.png" alt="At 23:00, lemon juice and soy milk are overdue." />
  <img width="31%" src="docs/images/discard.png" alt="Staff record 75 ml of discarded lemon juice and select the reason." />
  <img width="31%" src="docs/images/morning.png" alt="At 08:00, the manager sees the unresolved soy milk and 75 ml of waste." />
</p>

**From one shift to the next.** Two overdue batches at closing. The team discards 75 ml of lemon juice. By morning, the manager can see exactly which batch still needs attention.

The silent [19-second video](src/assets/tossit-shift.mp4) loops only on the entry screens. You can pause it. With reduced motion enabled, a still appears until you press play.

With Node.js 22.13+ and npm installed, run these commands from the repository root.

```sh
npm ci
npm run build:demo
npm run preview:demo
```

Open the local URL printed by Vite. The [standalone walkthrough](demo/README.md) uses Hebrew labels and synthetic data. It needs no credentials.

1. Choose **כניסה כעובד** (staff). At 23:00 two batches are overdue.
2. Choose **נגמר / נזרק** on the lemon juice, then **נזרק** (discarded). Change the quantity from 250 to **75 ml**, confirm and advance to the next check. One batch remains unresolved.
3. Choose **מעבר לסיכום המנהל** (manager handover). The 08:00 view shows the outstanding soy milk and 75 ml of recorded waste.
4. Reset with **איפוס הדמו**. Try opening a second lemon juice at night. The morning view distinguishes the newly expired batch from the one left over from the evening.

## How the checks work

```mermaid
flowchart TD
    A[Record a batch] --> B[Calculate expiry]
    B --> C{Expired and open?}
    C -->|Yes at evening check| D[Remind on-shift staff]
    D --> E{Recorded outcome?}
    E -->|Finished| F[Close batch]
    E -->|Discarded| G[Record quantity and reason]
    E -->|Still open| H[Recheck at the next slot]
    H --> I[Include unresolved items in morning summary]
    C -->|Newly expired at 08:00| I
```

The morning check queries current stock independently. A missed evening notification does not remove a batch from consideration. A product that was never recorded stays invisible to the system. The goal is less manual follow-up and avoidable waste. No time or cost savings have been measured.

## What it does

**Accounts and permissions**
- Three roles: **admin** (whole business), **manager** (one department), **staff** (one department,
  inventory actions only during an active shift). Departments are `bar` and `kitchen`.
- No public sign-up. The business admin creates, edits and **deactivates** employees through
  server-side functions; a deactivated account keeps its history and can no longer sign in.
- Menus, routes and Firestore security rules enforce the same scope. A missing or disabled profile
  gets no access.

**Inventory**
- Admins and managers maintain a product catalog per department: name, unit (kg, ml or count),
  shelf life in whole days, optional category and fridge.
- Staff open an item by choosing a product, an optional fridge and an amount. Name, unit and expiry
  come from the catalog on the server. Kilograms may be decimal (e.g. 0.5); millilitres and counts use whole numbers.
- Each item is closed exactly once, as **finished** or **discarded** (with discarded amount and reason:
  expired / damaged / other). If two people close the same item at once, one succeeds and the
  other sees "already closed" — never a false success.
- The inventory list updates live across devices.
- Discard report with date range and reason filter, grouped by product and unit.

**Offline**
- Opening and closing items work without a connection. The action is saved on the device first
  (IndexedDB), shown as "ממתין לשליחה", and replayed when the connection returns, with the original
  opening time. A stable operation ID lets the server recognize retries.
- Failed actions (e.g. the item was closed elsewhere) stay visible with a Hebrew reason and an
  explicit "נסה שוב". Pending work is bound to the signed-in account and business and is not shown
  to, or sent by, another account on the same device.
- Catalog, settings, users and shift changes need a connection; the app says so.

**App and notifications**
- Installable PWA with one service worker: the app opens offline, updates wait for the user's
  "עדכן עכשיו", and only the app's own files are cached (no API data).
- Scheduled push notifications from the server: evening reminders (23:00, 23:20, 23:40 Israel time)
  to on-shift staff with expired items, and an 08:00 summary for admins/managers. Each user turns
  notifications on per device from the menu ("התראות במכשיר"); nothing is requested on launch.
  **Requires deployment configuration** (VAPID keys, deployed functions) — until then the app shows
  notifications as not available.
- Business settings (admin): evening reminders, morning summary, end shifts automatically at midnight.

## Architecture

| Layer | Technology |
| --- | --- |
| UI | React 19, TypeScript, Vite, MUI, RTL Hebrew |
| Data & auth | Firebase Auth, Cloud Firestore with tested security rules |
| Server | Neon Functions (Node 24): employee/device callable HTTP API and scheduled notifications; legacy Firebase host retained for emulator compatibility |
| Offline | IndexedDB operation queue + replay (`src/offline`) |
| PWA | `vite-plugin-pwa` `injectManifest`; single worker `src/pwa/service-worker.ts` served at `/service-worker.js` |

```
src/
├── app/         routes, access matrix, entry point
├── pages/       login, dashboard, admin screens
├── components/  inventory list, forms, navigation
├── features/    reports, settings, form rules
├── api/         Firestore and callable adapters
├── domain/      shared contracts and inventory rules
├── offline/     durable queue, replay, provider
├── pwa/         service worker, update prompt, sync status, notification controls
└── test/        domain and rules tests
functions/       server functions and tests
tests/browser/   Playwright tests against the emulators
docs/            release gates, pilot checklist, delivery handoffs
```

## Running locally

Requirements: **current Node 22.x, at least22.13** (`.node-version`) for the frontend, **current Node 24.x** for the Neon server artifact, and **Java 21** for Firebase emulators. The Neon ZIP build also uses the Python 3 standard library.

```bash
npm ci
npm ci --prefix functions
npm run dev            # http://localhost:5173
```

> ⚠️ Plain `npm run dev` connects to the **live** Firebase project configured in
> `src/services/firebase.ts`. For demos and experiments use the emulators below.

### Local demo with emulators (no real data)

The emulators use the demo project `demo-tossit-auth`; nothing reaches the live project.

```bash
npm run build:functions
npx firebase emulators:start --only auth,firestore,functions --project demo-tossit-auth
# in another terminal
VITE_USE_FIREBASE_EMULATORS=true npm run dev
```

1. **First admin (emulator only):** in the Emulator UI (http://127.0.0.1:4000) create an Auth user,
   then a Firestore document `users/<that uid>` with
   `{ uid, email, fullName, role: "admin", department: "bar", businessId: "demo-business", isActive: true }`.
   Public sign-up is disabled by design; in production the first admin is created with a trusted
   Admin SDK step (see [docs/RELEASE.md](docs/RELEASE.md)).
2. Follow the [demo script](docs/PILOT.md#demo-script-about-10-minutes).

## Tests

| Command | What it covers | Needs |
| --- | --- | --- |
| `npm run test:run` | UI, domain, offline queue, worker logic | — |
| `npm run test:functions` | server functions | — |
| `npm run test:rules` | Firestore security rules | Java (emulator) |
| `npm run test:callables:neon` | host-neutral callable API with real Auth/Firestore SDKs | Java (emulators) |
| `npm run test:callables:neon:bundle` | isolated actual Neon artifact through the same SDK integration tests | Node 24, Java, Python 3 |
| `npm run test:callables` | real callable/Auth/Firestore integration | Java (emulators) |
| `npm run test:browser` | real Chromium: worker, offline reload & replay, role denial, account isolation | Java, Playwright Chromium |
| `npm run lint`, `npm run build`, `npm run build:functions` | lint and production builds | — |

GitHub Actions runs the existing set on Node 22 / Java 21 and adds a Node 24 Neon-host job (`.github/workflows`).

## Deploying

Deployment is a manual, owner-approved step. Prerequisites (dedicated Firebase server credentials stored in Neon, matching VAPID keys,
Neon/rules/client deployment, first-admin bootstrap, existing-profile review) and the release gates are
in **[docs/RELEASE.md](docs/RELEASE.md)**. The Neon path does not deploy Firebase Functions or require Firebase Blaze. Keep usage within the providers' Free quotas. Do not deploy the security rules without the matching client.

## Verification and limits

| Scope | Evidence |
| --- | --- |
| Portfolio walkthrough | Chromium at 390 and 1280 px. Synthetic state stays in the tab. Role switches and notification times are simulated. |
| Separate iPhone test environment | The [device follow-up](docs/handoff/PILOT_DEPLOYED_2026-12-27.md#device-follow-up-recorded-2026-12-29) records one offline opening synchronized once after reconnection. A manual Web Push test appeared on the lock screen. |
| Scheduled delivery | Scheduling logic is covered by tests. End-to-end timed delivery on a physical device still needs verification. |
| Hosted application | [Deployment history](docs/RELEASE.md) describes earlier builds. A branch build or demo result does not establish production rollout. |

For the engineering tradeoffs and a reproducible evaluation plan, see the [case study](docs/PORTFOLIO.md).

## Documentation

- [v1.0.0 release notes](CHANGELOG.md)

- [docs/RELEASE.md](docs/RELEASE.md) — release gates, deployment prerequisites, full check commands.
- [docs/PILOT.md](docs/PILOT.md) — demo script and device/pilot checklist.
- [docs/superpowers/plans/2026-11-09-tossit-two-agent-delivery.md](docs/superpowers/plans/2026-11-09-tossit-two-agent-delivery.md) — delivery plan.
- `docs/handoff/` — per-agent delivery records.

The [isolated device test record](docs/handoff/PILOT_DEPLOYED_2026-12-27.md) documents the earlier test setup. Sample shelf lives and quantities are fictional.
