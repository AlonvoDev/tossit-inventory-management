# TossIt engineering case study

## A handover that can survive a missed reminder

A staff member opens two bottles from the same product line on different days. Treating the product as a single stock total loses the information needed to decide which bottle has expired. TossIt records each opening separately. A batch keeps its own opening time, quantity and expiry. A later delivery of the same product does not clear the older exception.

## Decisions and tradeoffs

| Decision | Implementation | Failure it addresses |
| --- | --- | --- |
| Use one calendar policy for previews and dated writes | [Shared date rules](../functions/src/datePolicy.ts) resolve inclusive use days and date limits in Jerusalem time. | A late opening near midnight can otherwise show a different date on the device and server. |
| Preserve intent across retries | [Offline operations](../src/offline) persist account-scoped work locally before replay. | Opening an item with poor connectivity should not require entering it twice. A pending action still needs server confirmation. |
| Separate disposal from consumption | [Inventory selection](../src/features/inventory/itemSelection.ts) distinguishes open, expired, discarded and finished batches. | Treating every closed batch as waste inflates the discard report. |
| Recalculate outstanding work | [Notification selection](../functions/src/notifications.ts) checks current items, device binding, role, shift and business preferences. | A missing evening acknowledgment must not prevent the manager from seeing an unresolved item. |
| Isolate the public walkthrough | [Demo state](../src/demo/scenario.ts) reuses date calculation and filtering with an in-memory clock. | Visitors can explore without sharing a writable account, accessing records or sending notifications. |

## What to inspect in the code

Start with [the handover test](../src/demo/Demo.test.tsx). Compare its simulated steps with [server notification tests](../functions/test/notifications.test.ts) and [Firestore rules](../firestore.rules). The walkthrough explains the workflow. The authenticated app and server enforce real permissions and delivery rules.

## Evaluating the hypothesis

A future evaluation could compare similar shifts using three measures: manager minutes spent checking unresolved batches, share of recorded expired batches still open at 08:00, and discarded volume per product per shift. Count only items recorded in the system and report missing entries separately. Keep units separate. Translating discarded amounts into money requires verified unit costs and comparable sales volumes. No customer trial or savings figures are claimed.
