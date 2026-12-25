import { describe, expect, it, vi } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import { discardRow, expiredForDepartment, openingRow, parseKit, toIntegerQuantity, validIntegerQuantity } from './kitModel';
import { parseKitQuantity } from './quantity';
import { calculateDateExpiry } from '../../domain/datePolicy';
import type { InventoryItem } from '../../domain/contracts';
vi.mock('firebase/firestore', async importOriginal => importOriginal<typeof import('firebase/firestore')>());
const now = Date.parse('2026-12-25T10:00:00Z');
const product = { id: 'mint', productId: 'P01', name: 'נענע', businessId: 'a', area: 'bar' as const, type: 'kg' as const, shelfLifeDays: 3 };
const item: InventoryItem = { id: 'batch-mint', productName: 'נענע', type: 'kg', amount: 0.45, openingTime: Timestamp.fromMillis(now - 86400000), expiryTime: Timestamp.fromMillis(now), area: 'bar', businessId: 'a', userId: 'u', isThrown: false, discarded: false, finished: false };
describe('checklist kit quantities and calendars', () => {
  it('treats 0.45kg and 450g identically without truncation and supports decimal commas', () => {
    expect(parseKitQuantity('0.45', 'kg', 'kg')).toBe(450);
    expect(parseKitQuantity('0,45', 'kg', 'kg')).toBe(450);
    expect(parseKitQuantity('450', 'kg', 'g')).toBe(450);
    expect(openingRow(product, 450, 2, now, 'open-mint-123').command.input).toMatchObject({ amount: 0.45, datePolicy: { version: 2, usageDays: 2 } });
  });
  it.each(['0', '-2', '1e3', '0.0001', '', 'Infinity'])('rejects unsupported kg input %s', raw => expect(parseKitQuantity(raw, 'kg', 'kg')).toBeNaN());
  it('does not accept fractional counts or milliliters', () => {
    expect(parseKitQuantity('1.5', 'units', 'g')).toBeNaN();
    expect(parseKitQuantity('1.5', 'ml', 'g')).toBeNaN();
    expect(parseKitQuantity('450', 'ml', 'g')).toBe(450);
  });
  it('uses inclusive +2 and never extends the catalog expiry', () => {
    const row = openingRow(product, 450, 2, now, 'opening-label-123');
    if (row.command.kind !== 'open') throw Error('opening expected');
    expect(calculateDateExpiry(now, 3, row.command.input.datePolicy!).lastUsableDate).toEqual({ year: 2026, month: 12, day: 26 });
    expect(() => openingRow(product, 450, 4, now, 'opening-label-123')).toThrow();
  });
  it('preselects only expired open batches in the requested department, including exact expiry', () => {
    expect(expiredForDepartment([item, { ...item, id: 'future', expiryTime: Timestamp.fromMillis(now + 1) }, { ...item, id: 'closed', discarded: true }, { ...item, id: 'kitchen', area: 'kitchen' }], 'bar', now).map(row => row.id)).toEqual(['batch-mint']);
  });
  it('records decimal waste exactly and refuses more than the batch', () => {
    expect(discardRow(item, 450, 'discard-mint-123').command.input).toMatchObject({ action: 'discarded', discardedAmount: 0.45 });
    expect(() => discardRow(item, 451, 'discard-mint-123')).toThrow();
  });
  it('rejects malformed or duplicate template rows', () => {
    const template = { id: 'morning', name: 'קיט בוקר', businessId: 'a', area: 'bar', revision: 1, entries: [{ productId: 'mint', quantity: 450, usageDays: 2 }] };
    expect(parseKit(template)).toEqual(template);
    expect(() => parseKit({ ...template, entries: [...template.entries, ...template.entries] })).toThrow();
    expect(() => parseKit({ ...template, entries: [{ ...template.entries[0], quantity: 0.45 }] })).toThrow();
  });
});

it('never silently rounds a legacy sub-gram batch into the integer checklist quantity', () => {
  const grams = toIntegerQuantity(1.2344, 'kg');
  expect(grams).toBeCloseTo(1234.4, 8);
  expect(validIntegerQuantity(grams, 'kg')).toBe(false);
  expect(toIntegerQuantity(0.29, 'kg')).toBe(290);
});
