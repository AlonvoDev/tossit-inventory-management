# TossIt release pilot checkpoint — 2026-12-07

## Scope

Candidate base: Claude's reviewed `525d4f7674af4ae45f61fd3b0cbb6646cb8a1c3d`. The manual staff-label date flow and image recognition are separate. The proposed first release is the manual flow; do not change production, enable scanning or configure push in this checkpoint.

The browser CI runs the inventory smoke tests twice, with the date-policy switch off and on. The regression verifies two materially different modes: off means a local review draft affects neither the request nor the stored item; on means the staff enters an explicit historical Jerusalem time, sees an explicitly local expiry preview offline, reloads, and receives the verified writer's expiry after one saved item on reconnect. It runs with synthetic users and local Auth/Firestore emulators. Chromium at a phone viewport is not a physical-phone pilot.

## Scanner feasibility: real photos, local only

Ran Tesseract 5 with Hebrew and English on all ten existing examples, with an additional manually oriented tight crop on nine. Used sparse-text mode on originals and block mode on crops. No image, screenshot, or raw OCR output was uploaded to an OCR service or added to Git.

- Printed production/expiry cases: across the three photos with explicit printed production/expiry, the full screenshots yielded no complete correct date pair. One tight crop recovered both date strings; its Hebrew field name was still misread. A multi-label shot did not produce a trustworthy set of dates.
- Handwritten cases: none of the remaining seven photos produced a complete reliable reading for review. The engine missed physical handwritten dates, could confuse the viewer's timestamp for a label value, and misread a usage-days marker. A manual crop alone did not resolve this.
- This is a small feasibility run, not a production accuracy estimate. Keep recognition disabled. Do not add a paid service or send real photos externally without an explicit data-handling decision. If revisiting scanning, test crop-first against independent camera originals and require abstention on ambiguous labels.

## Still required before enabling the manual date flow

1. Prepare a separate test Firebase Auth/Firestore project and test credentials and rules, then use a Neon function connected only to that Firebase project. The existing Neon branch named `staging` is **the endpoint used by the documented live deployment**; the name is not evidence of isolation. Do not deploy to it for this pilot or reuse its credentials.
2. On Alon's actual iPhone, open the isolated build in Safari and add it to the Home Screen. With a test staff user on shift, verify an explicit historical opening time, inclusive-use-day preview, offline pending state surviving a cold reopen, then exactly one synced item and the server-confirmed last usable day after reconnect. Check the keyboard/action visibility and existing manual entry. Capture build, phone/iOS, outcomes and rollback instructions as described in [PILOT.md](../PILOT.md).
3. Review the pilot results and ask for explicit production release approval. Until then keep `VITE_DATE_POLICY_V2_ENABLED` off on the live site. No claim about live date-policy behavior, the physical iPhone run, or staff rollout is made by this checkpoint.

## Local evidence

Node 22.23.5: 637 client tests, 58 Functions unit tests, and all seven Chromium tests in each flag mode (14 executions), using local Firebase emulators, passed. Both builds passed. Lint reported no errors and seven existing warnings. No physical iPhone or remote pilot was performed.
