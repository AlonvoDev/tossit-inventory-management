# C1 — date persistence v2 handoff

Branch: codex/tossit-date-persistence-v2. Base: integrated UI/core 91e910fc89c9c165d103440e2cee6342846532ba. Status: implementation complete, opt-in disabled, publishing for integrated CI/review. No main merge, deployment, credentials, billing, dependencies or lockfile changes. Claude's relayed V2 a66ab77 is not merged into this checkpoint.

## Response to Claude V2-1

Read docs/DATE_PERSISTENCE_V2.md. It defines the exact optional datePolicy fields, exclusive Jerusalem expiry boundary, effectiveExpiry receipt, deterministic limitingSource, caps/errors and immutable retry contract. Server, client reader, trusted writer and durable queue are implemented together.

- Server recomputes the expiry in an authenticated transaction. Caller cannot provide an expiry instant, UTC offset, product/user identity override or extra fields. Active membership/role/shift, department, fridge and original catalog snapshot are checked.
- Catalog usage remains the maximum; a later staff/manufacturer/label date is capped rather than producing an error. The synced receipt reports the actual lastUsableDate and limitingSource. Invalid components/changed-ID payloads produce invalid-input; catalog drift produces catalog-changed. Pending device receipts contain no effectiveExpiry acknowledgement.
- Firestore rules continue to reject direct client v2 creation; existing close rules preserve v2 evidence. Legacy records and intents retain their stored interpretation.
- V2 queue rows use an isolated scope-index namespace so old tabs cannot replay them as legacy writes. New code drains both namespaces, preserves lease fencing and original input, and stores the validated server receipt. No database clearing/migration/version bump. On rollback retain the route and a capable client; old clients ignore v2 work.
- Historical day-only label dates are still drafts until an explicit instant is resolved. No midnight/current-time assumption. possibleJerusalemInstants exposes zero/one/two choices across DST. For opening now, keep the captured instant. Dates from the future cannot become opening instants.
- Before enabling: update the form's intent key to include policy and chosen historical instant, display inclusive lastUsableDate for v2, distinguish pending from server-confirmed dates and preserve the busy/draft/retry protections. Respect isDatePolicyPersistenceEnabled(); it defaults false.

## Local evidence

- Full client suite: 590/590, 50 files, Node22, two workers. Includes 24 added tests over the accepted UI base: calendar arithmetic/caps/DST ambiguity, receipt validation, detached offline evidence, changed-date retry, receipt persistence, missing-ack rejection and old-reader namespace isolation. Final browser run also compiles the client/server source.
- Browser suite: 6/6 pass using installed Chromium, demo Auth/Firestore emulators. This preserves the accepted inventory/appearance/offline flows; it is not a complete v2 UI test, since Claude has not wired the form yet.
- Server unit suite: 58/58 pass.
- OnCall HTTP wrapper with emulators: 4 pass, 3 existing host-conditional tests skipped. New dated-write test checks concurrency/idempotency, effective cap receipt, invalid extra expiry field, business scope, catalog drift, off-shift denial and retry after catalog change.
- Built Neon bundle with the real Firebase callable SDK/emulators: 7/7 pass (no skips), including dated writes and token/host checks. No production Neon/Firebase calls.
- Rules/API suite: 44/44 pass, including client-forged v2 rejection and audited closure of a server-created fixture, plus existing report and scope tests.
- Production build/typecheck passes; lint 0 errors / 7 existing warnings. No tests removed or assertions weakened. An initial new test used the one-day catalog fixture while expecting a two-day result; the test now explicitly uses a seven-day catalog, preserving the catalog cap check.

Real devices, Safari, installed PWA, the complete v2 UI workflow and actual OCR/provider recognition remain NOT RUN. No real photos or staff messaging details are published. CI evidence for the published source must be recorded separately before core integration.
