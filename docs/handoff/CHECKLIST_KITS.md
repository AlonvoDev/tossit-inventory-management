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

## Verification and accepted integration

Final reviewed source: 849ad08a6e10f5c583f2e724610409f8272a1ac0. PR #9 (https://github.com/AlonvoDev/tossit-inventory-management/pull/9) merged normally into codex/tossit-core as bd4da481bb813533f3aba2748cc716a10a71a5c1 after all four jobs in CI run 51759276225 passed: build-and-unit, firebase-emulators (including the native Node22 Functions worker), neon-host and browser (date flag on and off). The merged tree was verified identical to the pinned source. This later acceptance update is documentation-only; CI results refer to that source, not this later docs commit.

- Full client suite: 675/675, 56 files, also run locally on the final code. Server unit suite: 59/59; rules/API: 49/49. Production build/typecheck passes; lint has zero errors and seven existing warnings.
- Browser: 9/9 with dates enabled and 9/9 disabled (18 executions). Final exact-source CI reran both modes after the atomic-manifest correction. Local viewport evidence covers light/dark at 320/390/1280, no horizontal overflow, 44px buttons, exact 0.45kg/450g editing, ml kept separate, kit save, offline reload/resume, one replay per product, and expired-only daily discard preserving fresh inventory.
- Built Neon bundle: 8/8 authenticated integration tests, including kg and ml authoritative calendar writes. The native worker is independently covered by CI.
- Two-tab overwrite was reproduced before its fix. It and stale-finish protection pass against actual fake-indexeddb transactions; final focused kit/controller/replay suite: 50/50. Legacy sub-gram weights require explicit review rather than silent rounding.

Main remains 84522ea9e23256f1044f35a4bcc8bd73ec3ce20b. No production deployment, activation, database migration, billing change or physical-phone pilot occurred. Actual iPhone/Safari/Home Screen/keyboard/screen-reader testing remains NOT RUN. Evidence: docs/ui-review/kits/.

## Isolated pilot

The user authorized completing the existing isolated Firebase/Neon pilot. Firebase CLI reauthentication succeeded on 2026-12-25. A dedicated pilot-only service account/key, two project-scoped roles and email/password setup need the explicit targeted approval requested after automatic review rejected that sensitive setup. No billing or production deployment is included. Keep credentials out of Git, handoffs and chat. Phone/Safari/Home Screen tests remain NOT RUN until Alon performs them against the verified pilot link.

Read-only recheck after the rejected setup confirmed tossit-pilot-api was not created and no bindings exist for it. Only the existing Firebase default service account was listed. No attempt was made to bypass the approval rejection.
