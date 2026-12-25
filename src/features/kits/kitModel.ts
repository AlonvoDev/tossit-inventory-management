import type { Department, InventoryItem, ItemUnit, OpenInventoryItemInput, CloseInventoryItemInput } from '../../domain/contracts';
import type { Product } from '../../types/Product';
import { calculateDateExpiry } from '../../domain/datePolicy';

export const MAX_KIT_ROWS = 50;
export interface KitEntry { productId: string; quantity: number; usageDays: number }
export interface InventoryKit { id: string; name: string; businessId: string; area: Department; revision: number; entries: KitEntry[] }
export type KitCommand = { kind: 'open'; input: OpenInventoryItemInput } | { kind: 'close'; input: CloseInventoryItemInput };
export interface RunRow { label: string; unit: ItemUnit; command: KitCommand }
export interface KitRun { version: 1; uid: string; businessId: string; department: Department; kind: 'open' | 'close'; rows: RunRow[] }
export const integerUnitLabel = (unit: ItemUnit) => unit === 'kg' ? 'גרם' : unit === 'ml' ? 'מ״ל' : 'יחידות';
export const toIntegerQuantity = (amount: number, unit: ItemUnit) => {
  if (unit !== 'kg') return amount;
  const grams = amount * 1000;
  // Correct only floating-point noise, never round a genuinely fractional gram in old data.
  return Math.abs(grams - Math.round(grams)) < 1e-7 ? Math.round(grams) : grams;
};
export const fromIntegerQuantity = (amount: number, unit: ItemUnit) => unit === 'kg' ? amount / 1000 : amount;
export const defaultQuantity = (unit: ItemUnit) => unit === 'units' ? 1 : 1000;
export const quantityStep = (unit: ItemUnit) => unit === 'units' ? 1 : unit === 'ml' ? 50 : 100;
export function validIntegerQuantity(value: number, unit: ItemUnit) {
  return Number.isSafeInteger(value) && value > 0 && value <= (unit === 'units' ? 10000 : 1000000);
}
export function parseKit(raw: unknown): InventoryKit {
  if (!raw || typeof raw !== 'object') throw Error('תבנית הקיט אינה תקינה');
  const kit = raw as InventoryKit;
  if (typeof kit.id !== 'string' || !kit.id || typeof kit.name !== 'string' || !kit.name.trim() || kit.name.length > 80
      || typeof kit.businessId !== 'string' || !kit.businessId || !['bar', 'kitchen'].includes(kit.area)
      || !Number.isSafeInteger(kit.revision) || kit.revision < 1 || !Array.isArray(kit.entries)
      || kit.entries.length < 1 || kit.entries.length > MAX_KIT_ROWS) throw Error('תבנית הקיט אינה תקינה');
  const seen = new Set<string>();
  for (const row of kit.entries) {
    if (!row || typeof row.productId !== 'string' || !row.productId || seen.has(row.productId)
        || !Number.isSafeInteger(row.quantity) || row.quantity < 1 || row.quantity > 1000000
        || !Number.isInteger(row.usageDays) || row.usageDays < 1 || row.usageDays > 3650) throw Error('שורת קיט אינה תקינה');
    seen.add(row.productId);
  }
  return { id: kit.id, name: kit.name, businessId: kit.businessId, area: kit.area, revision: kit.revision, entries: kit.entries.map(row => ({ productId: row.productId, quantity: row.quantity, usageDays: row.usageDays })) };
}
export function openingRow(product: Product, quantity: number, usageDays: number, openedAtMs: number, operationId: string): RunRow {
  if (!validIntegerQuantity(quantity, product.type) || !Number.isInteger(usageDays) || usageDays < 1 || usageDays > product.shelfLifeDays) throw Error('יש לבדוק את הכמות והתוקף');
  const input: OpenInventoryItemInput = { productId: product.id, amount: fromIntegerQuantity(quantity, product.type), openedAtMs, operationId,
    datePolicy: { version: 2, usageDays }, ...(product.fridgeId ? { fridgeId: product.fridgeId } : {}) };
  calculateDateExpiry(openedAtMs, product.shelfLifeDays, input.datePolicy!);
  return { label: product.name, unit: product.type, command: { kind: 'open', input } };
}
export function expiredForDepartment<T extends Omit<InventoryItem, 'area'> & { area: string }>(items: T[], department: Department, now: number): T[] {
  return items.filter(item => item.id && item.area === department && !item.finished && !item.discarded && !item.isThrown && item.expiryTime.toMillis() <= now)
    .sort((a, b) => a.expiryTime.toMillis() - b.expiryTime.toMillis());
}
export function discardRow(item: Pick<InventoryItem, 'id' | 'finished' | 'discarded' | 'isThrown' | 'amount' | 'type' | 'productName'>, quantity: number, operationId: string): RunRow {
  const amount = fromIntegerQuantity(quantity, item.type);
  if (!item.id || item.finished || item.discarded || item.isThrown || !validIntegerQuantity(quantity, item.type) || amount > item.amount) throw Error('כמות הזריקה אינה תקינה');
  return { label: item.productName, unit: item.type, command: { kind: 'close', input: { operationId, itemId: item.id, action: 'discarded', discardedAmount: amount, reason: 'expired' } } };
}

/** Cached manifests are untrusted input too; malformed local data must never crash or submit. */
export function parseKitRun(value: unknown): KitRun {
  if (!value || typeof value !== 'object') throw Error('רשימת העבודה השמורה אינה תקינה');
  const run = value as KitRun;
  if (run.version !== 1 || typeof run.uid !== 'string' || !run.uid || typeof run.businessId !== 'string' || !run.businessId
      || !['bar', 'kitchen'].includes(run.department) || !['open', 'close'].includes(run.kind)
      || !Array.isArray(run.rows) || run.rows.length < 1 || run.rows.length > MAX_KIT_ROWS) throw Error('רשימת העבודה השמורה אינה תקינה');
  const ids = new Set<string>();
  for (const row of run.rows) {
    if (!row || typeof row.label !== 'string' || !['kg', 'units', 'ml'].includes(row.unit) || row.command?.kind !== run.kind) throw Error('שורה שמורה אינה תקינה');
    const input = row.command.input;
    if (!input || typeof input.operationId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(input.operationId) || ids.has(input.operationId)) throw Error('מזהה פעולה שמורה אינו תקין');
    ids.add(input.operationId);
    if (row.command.kind === 'open') {
      const i = row.command.input;
      if (typeof i.productId !== 'string' || !i.productId || !Number.isSafeInteger(i.openedAtMs) || !Number.isFinite(i.amount) || i.amount <= 0
          || i.datePolicy?.version !== 2 || !Number.isInteger(i.datePolicy.usageDays) || i.datePolicy.usageDays! < 1 || i.datePolicy.usageDays! > 3650) throw Error('פתיחה שמורה אינה תקינה');
    } else {
      const i = row.command.input;
      if (typeof i.itemId !== 'string' || !i.itemId || i.action !== 'discarded' || i.reason !== 'expired' || !Number.isFinite(i.discardedAmount) || i.discardedAmount! <= 0) throw Error('זריקה שמורה אינה תקינה');
    }
  }
  return JSON.parse(JSON.stringify(run)) as KitRun;
}
