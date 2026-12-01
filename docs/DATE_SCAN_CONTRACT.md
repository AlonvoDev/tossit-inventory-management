# C0a — date evidence and scan review contract

**C1 update:** the opt-in inventory writer, v2 policy fields, offline identity/read compatibility and Claude integration seam are now specified in `DATE_PERSISTENCE_V2.md`. That implementation supersedes the historical statements below that inventory inputs/writers are entirely untouched. Version 1 scan DTOs and their explicit confirmation rules remain unchanged. The new client submission path is disabled by default until the UI/server rollout is verified.

2026-11-25. Implementation authorized by Alon. C0a is an additive foundation, not a v2 inventory writer or a deployed scanner. Read with TOSSIT_MASTER_PLAN.md.

## Confirmed staff-label business rule — 2026-11-25

Alon explicitly confirmed: the handwritten date on staff labels is the opening/preparation date, including when the printed field says תאריך יצור. The +N notation is the total number of permitted calendar days, with the opening/preparation day counted as day 1.

- Last usable calendar date = opening/preparation calendar date + (N - 1) calendar days.
- Opening on 25/11/2026: +1 ends on 25/11; +2 on 26/11; +3 on 27/11.
- +2 does not mean 48 hours from the opening timestamp. Add calendar days, not fixed 24-hour millisecond durations.
- Show the identified opening/preparation date, N, and calculated last usable date together for explicit review. Preserve corrections and source meaning.
- A factory production date remains distinct from a staff preparation date. The printed field name alone must not determine this meaning without label/source context.
- Missing year remains unresolved until supplied explicitly; screenshot timestamps and wine vintages cannot fill it. Missing time must not be invented.
- Version 1 has no structured relative-day field, and confirmed opened-at currently requires minute precision. Do not smuggle +N into an absolute expiry reading or bypass confirmation validation. Codex must extend the contract deliberately before Claude wires persistence.
- This settles inclusive day counting, not the exact end-of-day timestamp, DST conversion, or the relation between staff N and catalog/manufacturer limits.

Claude: use this rule in review copy and examples; request the additive duration/date-only adapter from Codex rather than changing queue payloads or date validators independently.

Codex: the existing inventory builder uses openedAtMs + shelfLifeDays * 86400000, so current production expiry does not implement this convention. C1 must coordinate the calendar-day policy, trusted writer/rules, reader/status boundaries, offline fingerprints/replay and old-record compatibility. Do not retroactively reinterpret stored expiries without an explicit migration design.

The user supplied real sample photos. They are qualitative examples, not a completed OCR benchmark or verified ground truth. Keep originals and messaging UI/personal details out of public Git. More images are not required to start; later evaluation should include independent camera originals and difficult cases.

## C0b / S0a extension available

### C1a staff-label calendar review

`src/domain/staffLabelUsage.ts` now provides `calculateLastUsableDate(openingDate, usageDays)` and `reviewStaffLabelUsage(decision)` for the confirmed inclusive-day convention. Both require a complete Gregorian date and an integer usage-day count between 1 and 3650 (the existing catalog bound). OCR strings such as `+3` are not silently coerced; the UI presents an editable numeric value for review.

The separate review decision is exactly `{ confirmed: true, openingDate: { year, month, day }, usageDays: 3 }`. Its result contains `source: 'staff-label'`, `confirmed`, `openingDate`, `usageDays`, and derived `lastUsableDate`. It accepts date-only preparation/opening evidence without inventing a time. It does not relax `confirmDateCandidate` or extend version 1 provider output. Call it only for the explicit review action, never directly on provider JSON. Confirmation-shaped data does not authenticate a user or authorize a write.

Claude can use these helpers for the staff-label review draft and show the final calendar date beside the opening/preparation date and usage days. Keep this draft separate from the existing scan DTO and opening payload until C1 persistence lands. No provider, inventory writer, rules, queue format or deployed behavior changes in C1a.

Integration checklist: `src/domain/inventory.ts` and `firestore.rules` must agree on a versioned expiry policy; `src/domain/contracts.ts` and `normalizeItem.ts` must preserve old records; `src/offline/inventoryController.ts` intent identity and `queueStore.ts` payload validation must include any new reviewed inputs; `src/offline/replay.ts` must preserve the original policy/evidence on retry. Audit online idempotency too. Existing stored expiries and queued operations must retain their original interpretation; do not clear queues or recalculate historical items. Calendar dates are not expiry instants: implement the Jerusalem day boundary separately and test DST before making this live.

`src/domain/dateScanReview.ts` adds `parseDateScanResult(value, expectedSource)` and `confirmDateCandidate(rawResult, expectedSource, candidateId, decision)`. Unknown provider output is runtime-validated, source is matched to the caller, results are bounded/detached, and confirmation is a separate explicit action. Stable DateScanError codes are invalid-scan-result, confirmation-required, candidate-not-found and opening-time-required.

This supersedes C0a's earlier statement that whole-result validation is not implemented. It does not supply authentication, a provider endpoint, request-generation binding or trusted inventory persistence. The UI must discard outdated async responses after cancel/account/source changes; a candidate ID only identifies a candidate in the supplied result. Do not interpret this parser as account authorization or calibrated recognition certainty.

`src/features/dateScan/evaluation.ts`, the synthetic dataset and `scripts/scan-evaluation.test.ts` provide aggregate scoring for recorded outputs; see SCAN_EVALUATION.md. Synthetic checks do not establish real print/handwriting accuracy. The existing C0a DTO/mocks are unchanged, so Claude can continue V0 without a forced mid-task contract migration.

## S1a request lifecycle available

The controller in src/features/dateScan/controller.ts now provides start/cancel/dispose, observable idle/scanning/ready/error states, account/business generation guards, deadlines and source-matched validation. Hebrew bounded messages are in errorMessages.ts. See DATE_SCAN_TRANSPORT.md for the adapter seam and cleanup obligations. No provider/backend endpoint is installed by S1a; the current server32KiB reader must not be reused for large photo payloads. This does not change the review DTOs or inventory writers.

## Available now

Import from `src/domain/dateEvidence.ts`:

- `DateEvidenceSource`: manual, packaging, staff-label.
- `DetectedDateMeaning`: opened-at, manufacturer-expiry, label-expiry, manufactured-at, unknown.
- `DateReading`: day precision with explicit Gregorian year/month/day, or minute precision with hour/minute and Asia/Jerusalem timezone.
- `DateScanCandidate`: id, rawText, meaning, reading (or null), issues.
- `DateScanResult`: version1, packaging/staff-label source, candidates/unreadable outcome, candidates array.
- `ConfirmedDateEvidence`: separate explicit user confirmation with a permitted meaning. A production/unknown reading cannot directly become confirmed opening/expiry evidence.
- `parseCalendarDate` and `parseDateReading`: validate explicit calendar components, preserve precision, reject coercion/missing fields/impossible dates/extra fields and return detached copies.

These types are a UI/adapter contract. Types alone do not validate a provider response or establish authorization. C0b validates result shape/content through parseDateScanResult; S1 still validates request scope, file limits and access before exposing a provider response. Never cast unknown model JSON directly to DateScanResult. A confirmed DTO is not a security capability; later trusted validation still checks every inventory write.

## Synthetic fixture for Claude V0/V4

```ts
import type { DateScanResult } from '../domain/dateEvidence';

const packaging: DateScanResult = {
  version: 1,
  source: 'packaging',
  outcome: 'candidates',
  candidates: [{
    id: 'candidate-1', rawText: 'לשימוש עד 28.11.2026',
    meaning: 'manufacturer-expiry',
    reading: { precision: 'day', date: { year: 2026, month: 11, day: 28 } },
    issues: [],
  }],
};

const incompleteStaffLabel: DateScanResult = {
  version: 1,
  source: 'staff-label',
  outcome: 'candidates',
  candidates: [{
    id: 'candidate-2', rawText: 'נפתח 25/11', meaning: 'opened-at',
    reading: null, issues: ['missing-year', 'missing-time'],
  }],
};
```

This fixture is deliberately missing a year/time. Show editable missing fields, do not choose the current year or midnight. Show more than one candidate when semantics are ambiguous. Manufactured-at stays visible as an unsupported input for the intended action, not an expiry suggestion. Unreadable outcome uses an empty candidates array with manual entry/retake. UI confirmation is a separate button; cancel returns to the unchanged draft.

## Precision and policy boundary

parseDateReading validates calendar/time components only. A Jerusalem local minute during a DST gap/repeated hour is not thereby a resolved instant. There is no default date-only expiry cutoff, missing-year inference or local-time-to-epoch conversion in C0a.

The inclusive staff-label day-count convention is confirmed above. Before C1 introduces writers, settle the exact date-only cutoff, missing label time, DST ambiguity and later corrections. The proposed effective expiry is the earliest applicable manufacturer/label cap and catalog-derived expiry. This policy is not implemented here. Staff-written expiry cannot lengthen catalog policy. Preserve original separate source meanings and audit metadata.

Existing OpenInventoryItemInput, InventoryItem, inventory builders/readers, Firestore rules and offline schema are untouched. Do not place these new DTOs into inventory writes or queue previews and assume they persist. C1 must implement readers/rules/fingerprints/replay/idempotency/version compatibility together. Until then a prototype may show date evidence, but actual production saves use the existing contract.

## Ownership and next tasks

Claude: V0 static/local interactive prototypes first, then presentation files after visual review. Use the above synthetic mocks; no real-image provider traffic, new server client or persistence fields. Ask for adapter changes through CLAUDE_REQUESTS.md.

Codex: finish C0 policy/compatibility design and S0 feasibility harness; later implement C1/S1 behind the agreed adapter. Actual packaging/handwriting accuracy cannot be measured until representative images and an accessible provider are available. Synthetic fixtures validate plumbing only, not recognition quality.
