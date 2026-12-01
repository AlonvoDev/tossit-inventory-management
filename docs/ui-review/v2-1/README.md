# V2-1 evidence — staff-label date persisted through C1 (opt-in, disabled by default)

Synthetic data, local Auth/Firestore emulators, and Codex's real HTTP callable host from `functions/lib` on 127.0.0.1:5001, the same host the repository browser suite uses.

**Flag-on run:** the client was built with `VITE_DATE_POLICY_V2_ENABLED=true`. This was a local test build only. Production activation is not enabled anywhere: `.env.example` still sets it to `false`.

## `v21-flag-on-checks.txt` — 16/16 PASS (light and dark, 390px)

- **Label dated today, `+2`.**
  - Payload: `datePolicy {version: 2, usageDays: 2}`, with the instant the form captured.
  - Server receipt: "לשימוש עד סוף 02.12.2026 (נקבע בשרת לפי ימי השימוש בתווית)".
  - The Firestore record has `expiryPolicyVersion: 2`, the `datePolicy`, `lastUsableDate` and `effectiveExpiry`.
- **List:** the v2 item shows the inclusive "סוף 02.12", not the exclusive midnight boundary.
- **Earlier label date (yesterday)** with no time stays unresolved: "נדרשת שעת פתיחה… לא נקבעת אוטומטית". With 18:30 entered, the record's opening instant is yesterday 18:30 in Jerusalem.
- **Offline:**
  - the receipt is a device calculation, explicitly not server-confirmed ("…עדיין לא נשמר בשרת… לפי חישוב המכשיר… התוקף הסופי ייקבע בשרת");
  - on reconnect the queued dated opening replays once through the server (v2 records +1, with `effectiveExpiry`);
  - no operations remain queued.

## `v2-flag-off-checks.txt` — 37/37 PASS (default build)

The default build behaves exactly like the accepted V2 checkpoint. The draft is display-only and marked "לא נשמר"; no time is asked; the payload has no `datePolicy`.

## Screenshots

- `after-{light,dark}-390-v21-*.png`: confirmed (today), synced receipt, list row, earlier date needing a time, offline pending.
- `flagoff-{light,dark}-390-draft-confirmed.png`: the default build.

## Not run

Real devices, Safari, screen readers, the production Neon host, real OCR.
