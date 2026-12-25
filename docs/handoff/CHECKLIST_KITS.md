# Checklist kits — implementation checkpoint

Owner: Codex. Branch: codex/tossit-checklist-kits, based on accepted core f624a9a.

## Requested behavior

Opening kits are editable shared business/department templates. A manager/admin composes a kit from existing catalog product IDs; staff run their own department kits. Admins can use both departments. No catalog products are guessed or created from names. The morning example can be built from bar mint/lemon/orange/cucumber/basil/brulee sauce, or kitchen salmon/noodles/chicken/thigh/striploin, once those entries exist in the catalog.

Each checked row has quantity, +/− and optional manual input; kg/grams are selectable. 0.45 kg and 450 g mean exactly the same stored quantity. Count and ml are whole numbers; weight supports up to three decimal kg places. Usage days are +/− only, inclusive of the opening day (+2 means today and tomorrow). The existing authoritative calendar writer caps expiry at the catalog limit. Increasing that limit requires a catalog management change, not a kit bypass. Default fridge comes from the selected catalog product.

Daily discard kits preselect only open expired batches in the requested department, as explicitly confirmed by Alon. Rows are grouped by quantity/weight/ml. They can be deselected or edited before the explicit batch confirmation. Each batch is closed in full; the entered discard amount is the wasted portion, not a partial-stock decrement. This existing close contract is explicitly explained before the action. Empty expired lists do not select fresh inventory.

## Reliability and access

- Shared `inventoryKits` collection: managers own department/admin both; staff read only; foreign businesses/departments denied. Revision transactions detect concurrent edits. Shared templates are inert/untrusted configuration, never permission grants. Strict client parsing validates entries; actual inventory APIs revalidate current catalog/session/shift. Rules constrain template scope, shape, size and revision.
- Kit input is frozen with one operation ID per row and a common opening instant, and persisted to the existing account/business-scoped IndexedDB cache **before any item write**. An interrupted run is offered for explicit resume; IDs/timestamps/amounts stay unchanged. Atomic compare-and-set cache transactions prevent two browser tabs from replacing an unfinished manifest, or a stale dialog from clearing a newer list. No IndexedDB schema upgrade or queue migration is needed. A bounded four-row pipeline calls the existing durable queue and calendar writer. No new bulk bypass/server role or auto-trigger.
- Each row shows synced, locally queued, failed or not sent. Partial success stays partial. Retry uses the original IDs. Changing account stops scheduling rows and reports cannot be exposed to the new account. Existing queued actions remain intact when a run is finished.
- The dialog refuses dismissal while work is unresolved. Staff must be on shift. Template edits require a connection. Running a warmed kit offline uses verified cached catalog and existing account-scoped replay. Flag-off builds disable calendar kit opening; discard kits remain available. Main and production settings are not changed.
- ml is a distinct catalog/item/report unit, validated as positive integers in preview, rules, authoritative dated writer, ordinary forms and reports. Existing kg records are not migrated or rounded. Product units cannot be changed in-place by rules, matching the existing API restriction.

## Verification

Local final verification: 672/672 client tests (56 files), 59/59 server unit tests, 49/49 rules/API tests. Production build/typecheck passes. Lint: zero errors, seven pre-existing warnings. Browser flag-on: 9/9 pass, including kit creation, exact kg/ml writes, offline reload/replay, expired-only discard, and light/dark 320/390/1280px fit/44px controls. Flag-off browser: 9/9 pass (18 browser executions total). Built Neon bundle: 8/8 authenticated integration tests pass, including the new ml writer case. Exact-source CI acceptance is recorded after it finishes. A final precision guard retains legacy fractional-gram quantities as invalid-for-review rather than rounding them; the targeted 21 tests pass after that small correction. The native calendar-writer integration test now covers both kg and ml. Evidence is in docs/ui-review/kits/. The two-tab overwrite regression was reproduced before the fix; it and a stale-finish guard pass using real fake-indexeddb transactions. The final focused kit/controller/replay run passes 50/50 after that fix. Final CI must cover the new exact source. No claim of a real iPhone pilot.

## Isolated pilot

The user authorized completing the existing isolated Firebase/Neon pilot. Firebase CLI reauthentication succeeded on 2026-12-25. A dedicated pilot-only service account/key, two project-scoped roles and email/password setup need the explicit targeted approval requested after automatic review rejected that sensitive setup. No billing or production deployment is included. Keep credentials out of Git, handoffs and chat. Phone/Safari/Home Screen tests remain NOT RUN until Alon performs them against the verified pilot link.

Read-only recheck after the rejected setup confirmed tossit-pilot-api was not created and no bindings exist for it. Only the existing Firebase default service account was listed. No attempt was made to bypass the approval rejection.
