import { inventoryController } from '../offline/runtime';
import { InventoryError } from '../domain/errors';
import type { OpenInventoryItemInput } from '../domain/contracts';
/** Enable only after deploying both server hosts and a calendar-aware display. Old queued v2 work still replays. */
export const isDatePolicyPersistenceEnabled = () => import.meta.env.VITE_DATE_POLICY_V2_ENABLED === 'true';
export async function openInventoryItem(input: OpenInventoryItemInput) {
  if (input.datePolicy !== undefined && !isDatePolicyPersistenceEnabled()) throw new InventoryError('unavailable', 'Calendar expiry writes are not enabled');
  return inventoryController.open(input);
}
export const closeInventoryItem = inventoryController.close;
export const subscribeSyncOperations = inventoryController.subscribe;
export const retrySyncOperation = inventoryController.retry;
