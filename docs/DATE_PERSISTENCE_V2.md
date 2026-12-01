# C1 — calendar expiry persistence contract

Additive, opt-in implementation. Production/default behavior remains legacy until the server, UI and VITE_DATE_POLICY_V2_ENABLED=true are deliberately deployed together. No provider/image upload, dependency, billing or production configuration changes.

## Client seam for Claude V2

Import OpenInventoryItemInput from src/domain/contracts and call the existing openInventoryItem API. Keep operationId and the complete input identical on retry. Use isDatePolicyPersistenceEnabled() from src/api/inventoryOperations to offer the new submit path only when enabled; do not claim the device/server saved a new date when disabled.

```ts
const input: OpenInventoryItemInput = {
  operationId: crypto.randomUUID(), productId, amount, openedAtMs,
  // fridgeId is optional, as before.
  datePolicy: {
    version: 2,
    usageDays: 2, // optional staff-label total, including opening day
    manufacturerExpiry: { year: 2026, month: 12, day: 10 }, // optional, last usable day
    labelExpiry: { year: 2026, month: 12, day: 5 }, // optional, last usable day
  },
};
```

Omitting datePolicy preserves legacy behavior. `{version:2}` alone opts into catalog-based calendar days. No implicit conversion of an old queued operation to v2. Reject unknown policy fields, invalid dates, missing years and non-integer durations (1..3650). Do not pass a model response directly as an approved input. Keep manual correction and a separate explicit confirmation.

openedAtMs remains an explicit opening instant; this checkpoint does not invent an hour for a historical day-only staff label. For opening now, retain the explicitly captured instant. For a historical local date/minute, use possibleJerusalemInstants(date, hour, minute) from src/domain/datePolicy: one result is unambiguous, zero is a skipped clock minute, two is a repeated clock minute. Require correction/explicit choice for zero/two; never take the first result by default or parse in the device's timezone. A missing year/hour stays an unresolved draft. The existing date-only staffLabelUsage helper remains useful for draft review before resolving the instant.

## Policy

- Derive openingDate in Asia/Jerusalem from the explicit instant.
- Effective usage days are min(catalog shelfLifeDays, optional staff usageDays). A label cannot extend catalog policy.
- Opening day is day 1. For opening on 25/11 and +2, last usable day is 26/11.
- expiryTime is an EXCLUSIVE boundary: the start of the following Jerusalem calendar day. It is not openedAtMs + N times 24h, nor a fabricated 23:59:59 precision.
- Manufacturer/label expiry caps mean the end of their supplied last usable day. The earliest applicable boundary wins. Already-past caps stay expired; they are not moved into the future.
- Shared pure code is functions/src/datePolicy.ts, re-exported by src/domain/datePolicy.ts, with no SDK/dependencies. Instant boundary conversion supports calendar boundary years 1970..9998; unsupported/overflowing dates fail explicitly.

## Display/read contract

### Server-confirmed receipt (V2-1)

`WriteReceipt` keeps operationId/itemId/state. A successfully synced v2 opening additionally returns `effectiveExpiry`:

```ts
{
  version: 2, expiryMs: 1795730400000,
  openingDate: { year: 2026, month: 11, day: 25 },
  lastUsableDate: { year: 2026, month: 11, day: 26 },
  limitingSource: 'staff-days', catalogDays: 7, usageDaysLimit: 2,
}
```

The numeric instant is the exclusive Jerusalem boundary; format lastUsableDate for the inclusive day. `limitingSource` is catalog, staff-days, manufacturer-expiry or label-expiry. `usageDaysLimit` is min(catalog days, staff days) BEFORE absolute expiry caps, not a count recomputed after those caps. Equal boundaries use deterministic priority: catalog/staff limit, manufacturer, then label. Full original policy remains on the record.

A label/staff duration later than catalog is not an error: it is capped, with catalog identified in the receipt. Invalid/missing date components are invalid-input (HTTP invalid-argument); catalog changes are catalog-changed (HTTP failed-precondition); changed drafts with a reused operation ID are invalid-input (HTTP already-exists). Keep the same operation ID and exact policy on retry, and start a new intent only for a deliberate new submission.

Offline pending receipts DO NOT include effectiveExpiry. Their preview is a device calculation, never server confirmation. Replay validates and durably stores the real acknowledgement metadata; same-intent retries after reload return it. Missing/malformed server metadata cannot mark a v2 intent synced. Lost-ack recovery reads metadata from the actual Firestore record. Final list display can read that record after sync. Only remove the draft-only notice on an actual enabled v2 submission; distinguish saved-on-device from server-confirmed dates.

Version 2 records preserve expiryPolicyVersion:2, datePolicy, openingDate and lastUsableDate, in addition to existing openingTime/expiryTime and inventory fields. normalizeItem preserves and validates these shapes, including IndexedDB previews. Old records have none of these fields and keep their stored instants.

Claude must display lastUsableDate as the inclusive day for v2 (e.g. "לשימוש עד סוף 26/11"). Do not label the exclusive next-midnight timestamp as the inclusive expiry date. Remaining time/expired status still compares the real expiryTime against now. Keep staff opening/preparation distinct from factory production. Physical photo OCR remains a separate adapter; no training/recognition quality claim is made here.

## Trusted writer and offline compatibility

New v2 writes go through the authenticated openDatedInventoryItem callable on the existing Neon host (native Firebase adapter retained for emulators/compatibility). The SDK supplies the token. The wrapper sends expectedActorUid, expectedBusinessId, captured catalogFingerprint and input; the server derives identity, role, department, product, unit, catalog life and fridge from authoritative records, then computes the expiry itself. It accepts no client expiry instant, UTC offset, actor/product overwrite or extra input fields.

The server transaction uses operationId as the document ID. Identical retries return the real receipt even after catalog/shift changes; different dates/amount/identity cannot reuse that ID. New writes check active membership, staff shift, scope, fridge and the original catalog fingerprint. Concurrent identical requests create one item.

Existing Firestore rules deliberately reject direct client v2 creation; they still authorize audited closing of server-created v2 items. No rule relaxation or migration is needed. Legacy SDK writes continue under their exact existing rules.

The queue stores datePolicy in the original input and fingerprints it; the controller detaches nested dates before awaits, prevents changed-date retries and preserves v2 preview metadata across reload. Device previews do not contain effectiveExpiry server acknowledgement metadata. Once synced, the actual receipt is retained, and can bridge a temporary collection-cache lag. Acknowledgement checks compare datePolicy too.

**Old-tab isolation:** dated operations use a separate scope-index namespace (`["calendar-v2",uid,businessId]`) inside the existing database. Old code queries only `[uid,businessId]`, so it cannot claim a new dated opening and silently downgrade it through its legacy writer. New code merges both namespaces in sequence order, checks operation-ID conflicts across both, and maintains lease fencing/retry independently of the key namespace. A regression queries IndexedDB exactly as the old reader did and sees only legacy rows. Cache/profile keys and legacy operation keys remain unchanged. No database-version bump, clearing, rebuilding or re-attribution of old queued intents.

Legacy intents still execute through their original SDK writer with their original instant/catalog policy. Disabling the UI flag prevents new v2 submissions but does not disable replay of already-queued v2 work; retain the server route and a v2-capable client on rollback. An older client ignores (rather than rewrites) new dated work until a capable version returns.

Claude: include the canonical datePolicy key and any explicitly selected historical instant in the opening-form intent key. Preserve the same ID/time/policy on retry. Changing an already-queued draft must not silently mutate or discard that queued intent; a deliberate new submission gets a new ID. Keep pending wording distinct from the synced effectiveExpiry receipt.

## Release and verification

Deploy the server route first, then the calendar-aware UI/reader, then opt in with the public client flag. Do not enable it before Claude completes the v2 form and date display. Main/production deployment is outside this checkpoint. Keep native/Neon host compatibility, auth scope, retry and offline checks in the release candidate.

Local evidence is recorded in docs/handoff/C1_DATE_PERSISTENCE_V2.md. Real phone/Safari, complete v2 UI flow and actual photo recognition remain pending.
