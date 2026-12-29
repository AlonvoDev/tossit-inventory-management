# TossIt · Portfolio walkthrough

Run `npm ci`, `npm run build:demo`, then `npm run preview:demo`. Serve only `demo/dist/` on a separate static origin. No environment file or authentication is needed.

Choose **התחלת סיור מודרך** for the interactive introduction or go directly to either role. The guide uses separate sample data. Finishing it starts a fresh staff session. Exit returns to role selection. No video is mounted during the guide or a shift.

1. Enter as staff. At 23:00 two bar batches are overdue.
2. Mark the lemon juice as discarded and enter 75 ml from the 250 ml batch. Advance to 23:20. Only the unresolved soy milk remains in the reminder.
3. Jump to the manager's 08:00 view. Check that only soy milk remains overdue and that the discarded volume is 75 ml. Reset to compare with direct manager entry.
4. Optional: open another lemon juice at 23:00. Its one-day inclusive shelf life ends at midnight in Jerusalem, so it becomes a new exception by morning.

All fixtures and changes live in memory. This simulates a reminder preview, without scheduling or sending Web Push. Staff and manager are example perspectives, not authentication. The full application enforces access separately. The demo shares the inventory card, quantity validation, expiry calculation, list filters and display status with the application. Quantities here are in millilitres only. No measured cost savings are claimed.

## Linking the sign-in screen

Set `VITE_PORTFOLIO_DEMO_URL` to the deployed HTTPS origin of the walkthrough **when building the full app**. Omit it until deployment. A missing, same-origin, non-HTTPS or non-root URL hides the link. Navigation sends no referrer, user identifier or sign-in token. The portfolio can also link to the standalone walkthrough directly.

## What the walkthrough demonstrates

The two evening exceptions are synthetic batches. Resolving one removes it from the next check. Finished stock and discarded stock are separate outcomes. Only discarded volume contributes to the displayed waste total. A second batch opened at 23:00 with one inclusive day expires at midnight and appears separately from unresolved evening stock at 08:00.

The full system uses a scheduled server function, account-scoped subscriptions and Web Push. The walkthrough simulates the clock and the visible results. It makes no network calls to production services and does not prove notification delivery, compliance or financial savings. It cannot detect an opening that nobody records.

## Verification

- After `npm run build:demo`, run `npx playwright install chromium` once and `node scripts/check-portfolio-demo.mjs demo/dist`. The check follows the 75 ml discard through the morning handover, checks reset and fails on external network requests. Set `E2E_CHROMIUM_PATH` to use an existing Chromium executable.
- Run `npm run test:run -- src/demo src/app` to exercise the scenario, role guards and demo URL policy.
- Run `npm run build:demo` followed by `npm run preview:demo`. Check both entry points and reset. Network requests should stay on the static origin.
- For the full app build, verify route chunks are present in the service worker precache after splitting them. Splitting reduces initial script execution. The PWA still fetches the offline assets during installation.
