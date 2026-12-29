import { describe, expect, it } from 'vitest';
import { calculateDateExpiry, datePolicyKey, jerusalemDayStart, parseDatePolicy, possibleJerusalemInstants, parseEffectiveExpiry } from '../../../functions/src/datePolicy';
const date = (year: number, month: number, day: number) => ({ year, month, day });

describe('versioned Jerusalem calendar expiry', () => {
  it('returns the controlling limit, rejects malformed receipts and detaches acknowledgement dates', () => {
    const at = Date.parse('2026-11-25T12:00:00Z');
    const calculated = calculateDateExpiry(at, 7, { version: 2, usageDays: 2 });
    expect(calculated.effectiveExpiry).toMatchObject({ limitingSource: 'staff-days', catalogDays: 7, usageDaysLimit: 2 });
    const parsed = parseEffectiveExpiry(calculated.effectiveExpiry);
    calculated.effectiveExpiry.lastUsableDate.day = 30;
    expect(parsed.lastUsableDate.day).toBe(26);
    expect(() => parseEffectiveExpiry({ ...parsed, limitingSource: 'ignore-catalog' })).toThrow();
    expect(() => parseEffectiveExpiry({ ...parsed, expiryMs: at })).toThrow();
    expect(() => parseEffectiveExpiry({ ...parsed, usageDaysLimit: 8 })).toThrow();
  });
  it('resolves explicit local minutes without choosing a skipped or repeated DST time', () => {
    expect(possibleJerusalemInstants(date(2026, 11, 25), 10, 30)).toEqual([Date.parse('2026-11-25T08:30:00Z')]);
    expect(possibleJerusalemInstants(date(2026, 3, 27), 2, 30)).toEqual([]);
    expect(possibleJerusalemInstants(date(2026, 10, 25), 1, 30)).toEqual([Date.parse('2026-10-24T22:30:00Z'), Date.parse('2026-10-24T23:30:00Z')]);
    expect(() => possibleJerusalemInstants(date(2026, 11, 25), 24, 0)).toThrow();
  });
  it.each([[1, 25], [2, 26], [3, 27]])('counts opening day as day one for +%i', (usageDays, day) => {
    const result = calculateDateExpiry(Date.parse('2026-11-25T12:00:00Z'), 7, { version: 2, usageDays });
    expect(result.lastUsableDate).toEqual(date(2026, 11, day));
    expect(result.expiryMs).toBe(Date.parse(`2026-11-${day}T22:00:00Z`));
  });
  it('resolves a 23-hour spring day and a 25-hour autumn day without fixed offsets', () => {
    expect(jerusalemDayStart(date(2026, 3, 28)) - jerusalemDayStart(date(2026, 3, 27))).toBe(23 * 3600000);
    expect(jerusalemDayStart(date(2026, 10, 26)) - jerusalemDayStart(date(2026, 10, 25))).toBe(25 * 3600000);
  });
  it('uses the Israeli opening date near UTC midnight and crosses years correctly', () => {
    const result = calculateDateExpiry(Date.parse('2026-12-31T23:30:00Z'), 2, { version: 2 });
    expect(result.openingDate).toEqual(date(2027, 1, 1));
    expect(result.lastUsableDate).toEqual(date(2027, 1, 2));
  });
  it('never extends catalog life and applies the earliest packaging/label cap', () => {
    const at = Date.parse('2026-11-25T12:00:00Z');
    expect(calculateDateExpiry(at, 2, { version: 2, usageDays: 15 }).lastUsableDate).toEqual(date(2026, 11, 26));
    expect(calculateDateExpiry(at, 10, { version: 2, manufacturerExpiry: date(2026, 11, 27), labelExpiry: date(2026, 11, 26) }).lastUsableDate).toEqual(date(2026, 11, 26));
    expect(calculateDateExpiry(at, 10, { version: 2, manufacturerExpiry: date(2026, 11, 24) }).expiryMs).toBeLessThan(at);
  });
  it.each([null, { version: 1 }, { version: 2, usageDays: '+2' }, { version: 2, usageDays: 0 },
    { version: 2, usageDays: 1.5 }, { version: 2, usageDays: 3651 }, { version: 2, offset: 120 },
    { version: 2, manufacturerExpiry: { month: 11, day: 25 } },
    { version: 2, labelExpiry: date(2026, 2, 29) }, { version: 2, expiryMs: 9999999999999 }])(
    'rejects coercion, missing year, invalid policy and caller expiry authority %j', raw => {
      expect(() => parseDatePolicy(raw)).toThrow();
    },
  );
  it('canonicalizes keys, detaches nested input and keeps legacy identity distinct', () => {
    const raw = { version: 2, labelExpiry: date(2026, 11, 26) };
    const parsed = parseDatePolicy(raw); raw.labelExpiry.day = 30;
    expect(parsed.labelExpiry?.day).toBe(26);
    expect(datePolicyKey(parsed)).toBe(datePolicyKey({ labelExpiry: date(2026, 11, 26), version: 2 }));
    expect(datePolicyKey(undefined)).not.toBe(datePolicyKey({ version: 2 }));
  });
  it('rejects unsupported epoch-era policy instead of guessing an era', () => {
    expect(() => jerusalemDayStart(date(1, 1, 1))).toThrow();
  });
});
