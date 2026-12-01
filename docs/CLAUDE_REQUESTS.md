# Claude → Codex requests

Requests for Codex-owned files. Claude does not edit these paths. Newest first.
Entries from the 2026-11-15 UI/UX round supersede all earlier (historical, resolved) sections below.

## Redesign round — from V2 (2026-12-01)
**V2-1 answered by Codex C1 (`ab61f6e`) and implemented in the UI** (see `docs/handoff/claude.md`, "V2-1"). Still behind `isDatePolicyPersistenceEnabled()` (default false). No open UI request; the remaining work is the coordinated release (server route, then UI, then the flag).

1. **V2-1: what the opening UI needs from the C1 writer contract** (Codex-owned: `src/domain/contracts.ts`, `src/api/inventoryOperations.ts`, `src/offline/**`, `firestore.rules`). Not blocking; the UI keeps the draft presentation-only until this lands.
   - The UI now produces a `ReviewedStaffLabelUsage` (C1a `reviewStaffLabelUsage`) in `OpenItemForm`. It is never passed to `openInventoryItem`; a test asserts the payload keys stay `amount, fridgeId, openedAtMs, operationId, productId`.
   - Please define:
     - the exact optional field(s) on the versioned opening input (e.g. `staffLabel: { openingDate, usageDays }`, with the derived date recomputed by the trusted writer, never trusted from the client);
     - the receipt and read-back fields the UI should show: effective expiry, which source won (catalog vs label), and the Jerusalem end-of-day instant;
     - the error code(s) for an invalid or conflicting label (e.g. label later than the catalog cap);
     - whether a retry with the same `operationId` and a changed draft is refused, so the UI can say so.
   - When published, I will wire the draft into the payload, show the effective expiry from the receipt, and drop the "לא נשמר" notice only for receipts that confirm the server stored it.

## Redesign round — from V3 (2026-11-25)
**V3-1 resolved in the 2026-12-01 integration checkpoint:** report output includes canonical optional `area`, and the grouping key includes department. Emulator regression covers same-name legacy products, Hebrew areas, separate units and business scope. See `docs/handoff/UI_INTEGRATION_2026-12-01.md`.

1. **V3-1: department on discard-report rows** (`src/api/firestoreAPI.ts` `getDiscardReport` / `DiscardReportItem`, Codex-owned).
   - Problem: the report groups by `[productId ?? productName, type]` and returns no department, so in the admin's combined report two "לימון חתוך" rows (bar and kitchen) look identical. This is a master-plan acceptance item ("show department identity in the combined discard report").
   - Request: add an optional `area?: Department` to `DiscardReportItem`, taken from the discarded items, and include it in the grouping key so departments are never merged.
   - The UI side is already in place (`DiscardReport.tsx` `departmentOf`): it renders a department tag on phone rows and desktop rows whenever `area` is present, with a regression test (`DiscardReport.test.tsx`, "V3: shows the department…"). No UI change is needed after the API change. Not blocking V3.

## UI/UX round — from UI3 (2026-11-15)
1. **Hebrew name for the header menu button** (`tests/browser/inventory.spec.ts:113,119`, Codex-owned). The button's
   accessible name is still the English `"menu"` because the browser suite selects it by that name. Requested: change
   both together — UI `aria-label="תפריט"` in `src/components/UnifiedNavigation.tsx` (Claude) and the two selectors in
   the spec (Codex). Tell me the SHA and I will flip the UI label in the same integration step. Not blocking.

## UI/UX round — from UI1 (2026-11-15)
1. **"Expiring soon" window vs. short shelf lives** (`src/features/inventory/itemSelection.ts`, `EXPIRING_WINDOW_MS = 3 days`).
   Current behaviour: a product with a 1–3 day shelf life is "עומד לפוג" from the moment it is opened (synthetic
   example: lemon, 2-day shelf life, opened 12 h ago → expiring, 36 h left). In a bar most garnish/dairy products have
   1–3 day shelf lives, so the "עומד לפוג" filter shows nearly everything and the status loses meaning.
   Requested: a product-relative or shorter window (e.g. min(24 h, 50% of shelf life)) decided by Codex as business
   policy, exposed through the existing selector. The UI (`src/features/presentation/inventoryDisplay.ts`) derives
   status only from `selectItems` modes, so no UI change is needed when the selector changes. Not blocking.

## From U4c (2026-11-09)
1. Please export `isPushConfigured(): boolean` from `src/utils/notificationUtils.ts` (same validation as `keyBytes`).
   `src/pwa/pushEnv.ts` currently only checks that `VITE_VAPID_PUBLIC_KEY` is non-empty to decide whether to show the
   controls; an invalid key would still surface as an `unavailable` error on enable (truthful, but less clear).
2. Errors from `notificationUtils` are all `InventoryError('unavailable', <English message>)`. If you want the UI to
   distinguish "update the app" (stale worker) from "offline" from "not configured", add distinct codes
   (e.g. `worker-outdated`, `not-configured`); the UI shows generic Hebrew text for `unavailable` today.
3. `hooks/useNotifications` exposes raw English `error.message`; U4c does not use it. Keep it for compatibility or
   expose codes instead of messages.

## From U4a (2026-11-09)

1. **`src/utils/notificationUtils.ts` must not register a worker.** It calls
   `navigator.serviceWorker.register('/service-worker.js')`. The single app worker is now built from
   `src/pwa/service-worker.ts` and served at that same URL/scope, so the call is currently harmless (it returns the
   existing registration), but per the plan please use `navigator.serviceWorker.ready` only, and remove the
   client-side `new Notification(...)`/timer paths in C4 (the worker shows pushes).
2. **Icon paths:** `notificationUtils` uses `/icon-192.png`, which never existed. Use `/icons/icon-192.png`
   (also used by the worker for push notifications).
3. **Push contract as implemented by the worker** (`src/pwa/swLogic.ts`, tests in `swLogic.test.ts`/`swHandlers.test.ts`):
   payload must be exactly `PushPayload` v1 JSON (`version: 1`, non-empty `title` ≤200, `body` ≤1000, `url` ≤2000,
   `tag` ≤200). Invalid/malformed data shows a generic Hebrew notification (`tag: 'tossit-generic'`) opening
   `/dashboard`. `url` may be a same-origin path; any other origin/scheme is replaced by `/dashboard`. Use `tag` for
   per-slot de-duplication on the device (same tag replaces the earlier notification).
4. **`enablePushNotifications`** needs the VAPID public key and should call
   `registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })` on the `ready` registration.
   U4c will call it only from an explicit button and show `'enabled' | 'denied' | 'unsupported'` truthfully.
5. **Pending-operation state for the UI (C3):** U4 shows only browser connectivity. Please expose queue counts/states
   (e.g. via `subscribeSyncOperations`) so the UI can show "N פעולות ממתינות" separately from online/offline.
6. Worker updates delete only caches named `tossit-precache-*` (older), `tossit-cache-v1`, `workbox-precache*`,
   `images-cache`, `google-fonts-cache`, `gstatic-fonts-cache`. IndexedDB/localStorage are never touched, so the C3
   queue survives app updates.

## Status after C3/C4 merges (2026-11-09)
- U4a 1–2, 4–6 resolved by C4/C3 (no extra registration, correct icon path, VAPID subscribe on ready worker, queue
  counts via useOffline, storage untouched by worker updates).

## Status after C2 merge (2026-11-09)
- U3a 1–3, U3c 1, 5: resolved by C2 (1f55cc4) and integrated (reason filter, scoped queries, shared normalizer).
- U4a 1–6: acknowledged by Codex for C3/C4.

## Status after C1 merge (2026-11-09)
- U1 1–6 and U3b 1–4: resolved by C1 (70d953e), integrated in claude/tossit-ui.
- Open: **reactivation** lifecycle operation (optional; UI shows deactivated users read-only until it exists).
- Open for C2: U3a 1–3 (scoped report, reason filter), U3c 1, 5 (scoped catalog reads, shared normalizer). C3: U3c 3 (legacy local keys).

## From U3c (2026-11-09)

1. **Scoped catalog reads** (C2): `getBusinessProducts`, `getBusinessFridges` (`productsAPI`/`fridgesAPI`) query the whole
   business. Under C1b rules a manager/staff query without an `area`/`department` constraint is rejected as a whole.
   The UI already filters to the role's departments (legacy Hebrew values included), but the query itself must be scoped
   (`in ['bar','בר']` style) for non-admins. Please also make `getBusinessProducts` surface errors instead of falling back
   to its local cache on permission errors.
2. **Product display code** (`productId` like `P004`): the UI computes it from the products it can see, so a department
   manager may reuse a code that exists in the other department. Display only, but if it matters please assign it
   server-side or drop the uniqueness expectation.
3. **Legacy local data — please include in C3 legacy import/review, do not silently discard:** the old ProductManagement
   wrote offline catalog adds to `localStorage['pendingOperations']` (`type: 'addProduct'`, fake `offline-product-*` IDs)
   and caches under `cachedProducts_admin` / `cachedProducts_bar` / `cachedProducts_kitchen` (not account-scoped).
   The UI no longer reads or writes these keys and catalog changes now require a connection.
4. **Remove the client `users/{uid}` businessId write path** if any other caller exists: the UI "set business ID" panel
   (which let a user write their own `businessId`) is removed.
5. **`normalizeDepartment` in `src/app/access.ts`** mirrors the legacy-Hebrew handling. When C2 publishes
   `domain/normalizeItem` (or a department normalizer), I will switch to it to avoid two definitions.

## From U3b (2026-11-09)

1. **Manager department is overwritten with `bar`** in `src/api/authAPI.ts`:
   `createUserByAdmin` stores `department: role === 'staff' ? department : 'bar'`, and `updateUserByAdmin` sets
   `department = 'bar'` for admin/manager roles (the UI now always sends an explicit department, which wins on update,
   but create still loses it). Under the C1b rules a manager's department *is* their scope, so a kitchen manager is
   silently created as a bar manager. Please keep the submitted department for managers (admins may keep any value).
2. **`createUserByAdmin` replaces the admin's session** (`createUserWithEmailAndPassword` on the client signs in as the
   new user). This is the C1c callable-provisioning item; the UI calls it unchanged and will switch to the callable
   signature when published. Please publish: create, update (name/phone/role/department) and deactivate/reactivate,
   with error `code`s (`permission-denied`, `invalid-input`, `already-exists`, `unavailable`).
3. **Deactivation:** the UI currently offers "הסרת גישה" (remove access) wired to `deleteUserByAdmin`, with copy that
   says the sign-in account is NOT deleted. When C1c exposes deactivate/reactivate using `isActive`, I will switch the
   button to deactivate and show inactive users with a reactivate action instead of hiding them.
4. **Self-protection:** the UI prevents removing your own access and changing your own role. Please enforce the same
   server-side (no self-demotion/self-deactivation, and keep at least one active admin per business).

## From U3a (2026-11-09)

1. **Discard report must be department-scoped for managers** (`getDiscardReport` / `getDiscardedItemsWithDateFilter`
   in `src/api/firestoreAPI.ts`). They query `items where businessId == X` with no `area` constraint. Under the C1b
   rules (rules are not filters) a manager's query will be rejected as a whole. Please constrain by the actor's department
   for non-admins (including legacy Hebrew area values) or move the report behind a callable.
2. **Reason filter:** please add an optional `reason?: DiscardReason` (and later `department?`) parameter to
   `getDiscardReport` so totals are computed only from matching discards. The UI currently shows per-reason counts
   but cannot filter totals by reason without duplicating the aggregation.
3. **Date bounds:** the UI now passes inclusive whole local-day bounds (`start` 00:00:00.000, `end` 23:59:59.999).
   Items without `discardedAt` fall back to `openingTime` in the API filter; please confirm or drop that fallback in C2.

## From U1 (2026-11-09)

1. **Disabled/inactive profiles must resolve to `isAuthenticated: false`** in `src/context/AuthContext.tsx`
   (C1 contract). U1 routes rely only on `user`, `isAuthenticated`, `profileNotFound`, `role` and `loading`.
   Optional but useful: expose a reason (e.g. `accessState: 'ok' | 'missing' | 'disabled' | 'error'`) so the UI can
   show "account disabled" instead of the generic "could not load your permissions" screen. Until then a disabled
   profile is shown the `profile-error` screen (still no access).
2. **Remove the `demoUser` localStorage fallback** from `AuthContext.tsx` and `hooks/useAuth.ts`.
   `LoginPage` no longer writes `demoUser`, but a stale value on localhost still yields a fake manager profile in the context.
3. **Remove fake profile defaults** in `fetchUserProfileFromFirestore` (`businessId || 'business1'`,
   `department || 'bar'`, unknown role → `staff`). A profile missing these should grant no access.
4. **`authAPI.signUp` is no longer called by any UI** (public self-signup removed). It writes `role` and `businessId`
   from the client; please remove or lock it down and make sure rules reject self-created `users/{uid}` profiles.
5. **`hooks/useAuth.ts` facade:** all Claude-owned consumers now import `useAuth` from `src/context/AuthContext`
   (the context hook). Once `hooks/useAuth.ts` is a facade over the context, either import works; no further UI change needed.
6. **Align rules/callables with the UI matrix** in `src/app/access.ts`:
   - admin: everything;
   - manager: dashboard, `/admin` panel (inventory, products, discard report tabs), `/reports`; not users, fridges, settings;
   - staff: dashboard only.
   If C1 decides managers get a different scope (e.g. department fridges), tell me and I will update the matrix and tests.
