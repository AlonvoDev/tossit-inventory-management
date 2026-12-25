# V2 manual-date integration review — 2026-12-25

Reviewed Claude source: 525d4f7674af4ae45f61fd3b0cbb6646cb8a1c3d, including its C1 merge. This candidate also preserves the existing release-pilot commits 866443a and d535e39 from 2026-12-07: flag-on/off browser coverage and isolated pilot configuration. They were already published work, not a new production environment or deployment in this review.

## Review corrections

1. **Unresolved dates silently fell back to a legacy opening (important).** With date persistence enabled, entering an invalid, unconfirmed, future or historical-without-time label and pressing the main submit could send an opening without datePolicy. That ignored the entered limit. The date component now reports dirty/unresolved state; the submit handler refuses that state even for a direct form submit. Users can explicitly cancel date entry to open normally. Collapsing the section does not silently remove the date. Existing flag-off draft behavior is preserved.
2. **Changing today's date after midnight reused the wrong retry intent.** Today-mode keys included neither the label's calendar date nor a historical instant. Deliberately changing the date to the next day after a failed submission produced a stale-time error before a second click could create the new intent. The reviewed opening date is now part of the key. Unchanged retries retain their original input/ID; deliberate date changes get a new intent immediately.
3. **Overflowing calendar-cap preview could crash the form.** A year-9999 label whose period overflowed the calendar could still invoke the shorter catalog-cap calculation outside the validated result path. The cap preview now requires a valid calculated label result; overflow stays an inline error and cannot submit.

Six regression scenarios failed before the fixes: four unresolved-date submission cases, the next-day changed-intent case, and calendar overflow. Existing protections and tests remain; the old assertion permitting an unresolved label to be silently dropped was replaced with the no-write requirement. A real-app browser assertion verifies partial date entry cannot enqueue a legacy opening before the user confirms the explicit time.

## Verification

Local Node22 verification covers the complete integrated candidate, not only isolated mocks:

- Full client suite: 650/650 pass, 53 files. Final production build/typecheck pass; lint has no errors and seven existing warnings.
- Real Chromium browser suite: 7/7 with VITE_DATE_POLICY_V2_ENABLED=true and 7/7 with it false (14 executions), using demo Auth/Firestore emulators and synthetic users. Covers partial-date guard, historical Jerusalem time, pending preview, offline reload, one replay, authoritative receipt and inclusive list date. Also retains permissions, logout privacy, one worker, employee creation and medium-width regressions.
- Firestore rules/API: 44/44 pass. Server unit suite: 59/59 pass, including existing pilot isolation checks.
- Five initial date-submit/intent regression cases failed before the fix; the separate overflow regression also failed before its fix. No test was removed or weakened to obtain a pass.

No production settings, VAPID, paid OCR/provider, credentials, real photos or data changed. Default date persistence remains off. The isolated pilot project/endpoint safeguards are retained; no claim is made that remote Hosting plus its authenticated API were deployed or verified in this turn. Physical iPhone/Safari/Home Screen, keyboard and screen-reader checks remain NOT RUN.

## Accepted integration

PR #8 (https://github.com/AlonvoDev/tossit-inventory-management/pull/8) was merged normally into codex/tossit-core as 1d05eddf89cf553d056dc50ebaca32346fddddf1 after all four jobs in CI run 51754232687 passed on source e79dd05b2fb6aff7393bd9a70cc1b6704a4e9eaf: build-and-unit, browser (flag on and off), firebase-emulators (including the native Node22 worker), and neon-host. The merged tree was verified identical to that tested source. This acceptance record is a later documentation-only update; those CI results refer to the pinned source, not this later docs commit. Main remains 84522ea9e23256f1044f35a4bcc8bd73ec3ce20b. No deployment or production activation occurred.

Read-only Neon verification on 2026-12-25 found the existing isolated project tossit-iphone-pilot (summer-mode-54915273), its pinned branch br-twilight-darkness-bg1c0xrm in archived state, and zero functions on that branch. This confirms the authenticated pilot API is not currently deployed there. Firebase Hosting readiness was not independently verified in this review. No resources were recreated or modified.

## Next gate

Complete the isolated pilot setup/verification described in IPHONE_PILOT_ENVIRONMENT.md and RELEASE_PILOT_2026-12-07.md, and run the real-device checklist in docs/PILOT.md. Do not deploy to the production Neon endpoint merely because its branch is named staging. Production activation/release remains a separate explicit gate after the pilot. Actual OCR stays disabled; the earlier local-only Tesseract feasibility findings remain in the release-pilot handoff.
