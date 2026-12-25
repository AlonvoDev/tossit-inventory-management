import type { Timestamp } from 'firebase/firestore';
import type { DatePolicyV2, PolicyDate, EffectiveExpiry } from '../../functions/src/datePolicy';

export type Department = 'bar' | 'kitchen';
export type ItemUnit = 'kg' | 'units' | 'ml';
export type DiscardReason = 'expired' | 'damaged' | 'other';
export type SyncState = 'pending' | 'synced' | 'failed';
export interface OpenInventoryItemInput {
  operationId: string;
  productId: string;
  amount: number;
  fridgeId?: string;
  openedAtMs: number;
  /** Optional, explicit v2 policy. Absent on every legacy queued intent. */
  datePolicy?: DatePolicyV2;
}
export interface CloseInventoryItemInput {
  operationId: string;
  itemId: string;
  action: 'finished' | 'discarded';
  discardedAmount?: number;
  reason?: DiscardReason;
}
export interface WriteReceipt { operationId: string; itemId: string; state: 'pending' | 'synced'; effectiveExpiry?: EffectiveExpiry }
export interface SyncOperation { operationId: string; itemId: string; state: SyncState; errorCode?: string }
export interface BusinessSettings {
  timezone: 'Asia/Jerusalem';
  eveningRemindersEnabled: boolean;
  morningSummaryEnabled: boolean;
  autoEndShiftsAtMidnight: boolean;
}
export interface PushPayload { version: 1; title: string; body: string; url: string; tag: string }
export interface InventoryItem {
  id?: string;
  productId?: string; // Absent only on legacy items; never inferred from a display code.
  productName: string;
  type: ItemUnit;
  amount: number;
  openingTime: Timestamp;
  expiryTime: Timestamp;
  expiryPolicyVersion?: 2;
  datePolicy?: DatePolicyV2;
  openingDate?: PolicyDate;
  lastUsableDate?: PolicyDate;
  effectiveExpiry?: EffectiveExpiry;
  userId: string;
  businessId: string;
  area: Department;
  fridgeId?: string;
  isThrown: boolean;
  discarded: boolean;
  finished: boolean;
  discardedAt?: Timestamp;
  discardedBy?: string;
  discardedByName?: string;
  discardedQuantity?: number;
  discardReason?: DiscardReason;
  finishedAt?: Timestamp;
  finishedBy?: string;
  finishedByName?: string;
  closedOperationId?: string;
  reminderSent?: boolean;
  adminNotified?: boolean;
}
