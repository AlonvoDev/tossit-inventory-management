# V2 evidence — staff-label date review draft (presentation only)

Synthetic data only: local Auth/Firestore emulators (`demo-tossit-auth`), staff account, the real opening dialog.

## What is shown

**Collapsed by default.** The opening form has an optional, collapsed section, "תאריך מתווית צוות (רשות)". When opened it contains:

- the opening/preparation date in three fields (day, month, year), with no year or time inferred;
- the usage-day count `+N`, with − / + buttons (48px);
- the **calculated last usable date**, announced live (`role=status`, `aria-live=polite`).

The opening day is day 1, so `+2` means the opening day and the next day. The calculation uses C1a's `calculateLastUsableDate`.

**Confirming** ("אישור טיוטה", or Enter in a field) runs `reviewStaffLabelUsage` and shows a **draft** with an explicit notice:

> טיוטה בלבד: התאריך מהתווית **לא נשמר** עם הפריט. התוקף נקבע כרגע לפי הקטלוג.

The draft can be edited or removed. Enter never submits the opening form.

**When the item is opened:**

- the payload is exactly the existing contract: `operationId, productId, amount, fridgeId, openedAtMs`;
- the result message adds "תאריך התווית לא נשמר עם הפריט (טיוטה בלבד).";
- the draft is cleared;
- a failed opening keeps the draft for the retry.

**Scanning is not wired.** The section says "סריקת תווית עדיין אינה זמינה; הזנה ידנית בלבד". It shows no scan or saved success.

## Files

- `after-{light,dark}-{320,390,1280}-draft-{empty,invalid,confirmed}.png`
- `system-390-draft-after-device-dark.png`: device switched to dark while the dialog is open; the typed draft and the calculation are kept.
- `integration-{light,dark}-{390,1280}-reports.png`: the discard report from real API output (Codex V3-1). The same product appears twice, tagged "בר" and "מטבח".
- `v2-checks.txt`: **37/37 PASS**, in light and dark at 320, 390 and 1280px:
  - invalid input is flagged inline with `aria-invalid`;
  - `+2` from 25.11.2026 gives 26.11.2026;
  - no horizontal overflow in the dialog;
  - every draft control is at least 44px (inputs measured by their field container);
  - the "+N" field renders LTR;
  - Enter confirms the draft and does not submit the opening form;
  - a live change of the device appearance keeps the draft.

## Not done (waiting for Codex)

The draft is not persisted, queued or sent, and it does not change expiry. That needs the versioned C1 writer, readers, rules, queue fingerprints and replay. There is no real label scan or provider.

Real devices, Safari and screen readers were NOT RUN.
