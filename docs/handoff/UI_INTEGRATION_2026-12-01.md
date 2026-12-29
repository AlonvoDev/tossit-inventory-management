# V1/V3 integration acceptance — 2026-12-01

**Published and merged:** PR6, source bff1ee3471e6d251f9f50237f33ad326aecd026c, merged normally into codex/tossit-core at 1a2882e1aeb73ff1466de488f9391a94be7df976. All four source CI jobs passed in run46617829826 (build-and-unit, browser, firebase-emulators, neon-host). The local core tree matches the tested source exactly; working tree clean. Claude may merge this pinned core checkpoint. This evidence-only update does not change the tested application tree. Main and production unchanged.

Claude source reviewed: c6c3512677fdccabf4ed675de27891e221adc837 (V1 fixes over V3 56eaaec). Normal local merge with Codex staff-calendar source b8b29bb. PR5 merged into codex/tossit-core at 443ac3b096e7af0d84e1f4a05def99f156a8012e. No main merge or deployment.

## Accepted UI work

V1-R1, V1-R2 and the theme-color follow-up are accepted in the integrated candidate, superseding the historical HOLD on 0092592 in docs/ui-review/V1_CODEX_REVIEW.md. The list measures its own width and uses stacked rows below 960px. Table fields have explicit placements; closed details and sync information occupy subsequent rows. Both theme-color entries follow resolved appearance before and after React loads.

V3 restyling is accepted for integration. Codex completed V3-1: DiscardReportItem now carries optional canonical area, and aggregation keys include department, product identity and unit. Legacy Hebrew areas normalize to canonical departments. Actual API output supplies the tags already implemented in Claude's report. No schema/rules change is needed for this report read.

## Independent checks

- Full client suite: 566/566 tests, 49 files, Node 22.23.4, npm run test:run -- --maxWorkers=2.
- Initial high-concurrency run: 565 passed, one existing offlineController permission test returned pending before its 10ms replay window. No test/production timeout changed; the complete reduced-concurrency rerun passed all 566. Keep this timing sensitivity visible.
- Production build passes; lint 0 errors / 7 existing warnings.
- Expanded browser suite: 6/6 pass, local Auth/Firestore emulators, installed Chromium via E2E_CHROMIUM_PATH. New committed regression uses the signed-in app in both appearances at 899/900/960/1024/1280, checking action clipping, hit-testing, 44px height and discarded dates against column headings.
- Firestore rules/API suite: 43/43 pass, 2 files. New report regression covers same-name legacy batches across departments, Hebrew normalization, kg/units separation, quantities/count/average, reason filtering and business isolation.
- Claude source CI: all four groups passed (run45677343435). This is source evidence, not CI evidence for this new integrated commit.
- NOT RUN: physical phones, Safari, installed PWA, screen readers. No real photos or business records published.

## Date persistence boundary / next work

C1a's calendar-day review helper is available, but inventory persistence still uses legacy opening instant + shelfLifeDays times 24h. Do not connect the date draft directly to existing OpenInventoryItemInput or silently change historical records/queued intents.

Firestore rules verify the legacy calculation. A trusted versioned writer must compute the Jerusalem day boundary and applicable caps; accepting a client-selected timezone offset would not establish that boundary. Coordinate server validation, operation identity, online retry, queue schema/fingerprints/previews/replay and readers before enabling new writes. The last usable date counts opening day as day one. Missing year/time and factory production versus staff preparation remain explicit evidence distinctions. Real provider recognition is not wired or measured.

Claude: V1/V3 accepted at the pinned source. V2/V4 persistence waits for Codex's writer contract. C1a helpers can be used only for a separate date-only review draft. Do not independently edit Firebase rules, queues or package locks.
