/** Shared pure calendar policy: usable by the server and offline previews; no SDK dependencies. */
export interface PolicyDate { year: number; month: number; day: number }
export interface DatePolicyV2 {
  version: 2;
  usageDays?: number;
  manufacturerExpiry?: PolicyDate;
  labelExpiry?: PolicyDate;
}
export type ExpiryLimit = 'catalog' | 'staff-days' | 'manufacturer-expiry' | 'label-expiry';
export interface EffectiveExpiry {
  version: 2; expiryMs: number; openingDate: PolicyDate; lastUsableDate: PolicyDate;
  limitingSource: ExpiryLimit; catalogDays: number; usageDaysLimit: number;
}
export function parseEffectiveExpiry(value: unknown): EffectiveExpiry {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid expiry receipt');
  const r = value as Record<string, unknown>;
  const fields = ['version', 'expiryMs', 'openingDate', 'lastUsableDate', 'limitingSource', 'catalogDays', 'usageDaysLimit'];
  if (Object.keys(r).length !== fields.length || !fields.every(k => Object.prototype.hasOwnProperty.call(r, k)) || r.version !== 2 || !Number.isSafeInteger(r.expiryMs)
      || typeof r.limitingSource !== 'string' || !['catalog', 'staff-days', 'manufacturer-expiry', 'label-expiry'].includes(r.limitingSource)) throw new Error('Invalid expiry receipt');
  const catalogDays = days(r.catalogDays), usageDaysLimit = days(r.usageDaysLimit);
  if (usageDaysLimit > catalogDays) throw new Error('Invalid expiry limits');
  const openingDate = policyDate(r.openingDate), lastUsableDate = policyDate(r.lastUsableDate);
  if (key(lastUsableDate) !== key(jerusalemDate((r.expiryMs as number) - 1))) throw new Error('Invalid last usable date');
  return { version: 2, expiryMs: r.expiryMs as number, openingDate, lastUsableDate,
    limitingSource: r.limitingSource as ExpiryLimit, catalogDays, usageDaysLimit };
}
export function policyDate(value: unknown): PolicyDate {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid calendar date');
  const r = value as Record<string, unknown>;
  if (Object.keys(r).length !== 3 || !['year', 'month', 'day'].every(k => Object.prototype.hasOwnProperty.call(r, k))) throw new Error('Incomplete calendar date');
  const { year, month, day } = r;
  if (typeof year !== 'number' || typeof month !== 'number' || typeof day !== 'number'
      || !Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)
      || year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) throw new Error('Invalid calendar date');
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  if (day > [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]) throw new Error('Invalid day');
  return { year, month, day };
}
function days(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 3650) throw new Error('Invalid usage days');
  return value;
}
export function parseDatePolicy(value: unknown): DatePolicyV2 {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid date policy');
  const r = value as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(r, 'version') || r.version !== 2 || Object.keys(r).some(k => !['version', 'usageDays', 'manufacturerExpiry', 'labelExpiry'].includes(k))) throw new Error('Invalid date policy');
  return { version: 2,
    ...(Object.prototype.hasOwnProperty.call(r, 'usageDays') ? { usageDays: days(r.usageDays) } : {}),
    ...(Object.prototype.hasOwnProperty.call(r, 'manufacturerExpiry') ? { manufacturerExpiry: policyDate(r.manufacturerExpiry) } : {}),
    ...(Object.prototype.hasOwnProperty.call(r, 'labelExpiry') ? { labelExpiry: policyDate(r.labelExpiry) } : {}),
  };
}
export function datePolicyKey(value: unknown): string {
  return value === undefined ? 'legacy' : JSON.stringify(parseDatePolicy(value));
}
function utcCarrier(date: PolicyDate): Date {
  const value = new Date(0);
  value.setUTCFullYear(date.year, date.month - 1, date.day);
  return value;
}
function addDays(date: PolicyDate, count: number): PolicyDate {
  const value = utcCarrier(date);
  value.setUTCDate(value.getUTCDate() + count);
  return policyDate({ year: value.getUTCFullYear(), month: value.getUTCMonth() + 1, day: value.getUTCDate() });
}
const formatter = new Intl.DateTimeFormat('en-US-u-ca-gregory-nu-latn', {
  timeZone: 'Asia/Jerusalem', year: 'numeric', month: 'numeric', day: 'numeric',
});
export function jerusalemDate(at: number): PolicyDate {
  if (!Number.isSafeInteger(at)) throw new Error('Invalid instant');
  const parts = formatter.formatToParts(at);
  const part = (name: string) => Number(parts.find(p => p.type === name)?.value);
  return policyDate({ year: part('year'), month: part('month'), day: part('day') });
}
const key = (date: PolicyDate) => date.year * 10000 + date.month * 100 + date.day;
/** Earliest instant of a Jerusalem date, including dates whose midnight is skipped/repeated. */
export function jerusalemDayStart(value: unknown): number {
  const date = policyDate(value);
  if (date.year < 1970 || date.year > 9998) throw new Error('Unsupported policy year');
  const target = key(date);
  const center = utcCarrier(date).getTime();
  // Bounded half-hour scan brackets the first date occurrence without assuming a fixed UTC offset.
  const step = 30 * 60 * 1000;
  for (let high = center - 36 * 3600000; high <= center + 36 * 3600000; high += step) {
    if (key(jerusalemDate(high)) !== target) continue;
    let low = high - step;
    while (high - low > 1) {
      const middle = Math.floor((low + high) / 2);
      if (key(jerusalemDate(middle)) === target) high = middle;
      else low = middle;
    }
    return high;
  }
  throw new Error('Calendar date cannot be resolved');
}
export function calculateDateExpiry(openedAtMs: number, catalogDays: number, raw: unknown) {
  const policy = parseDatePolicy(raw);
  const openingDate = jerusalemDate(openedAtMs);
  const count = Math.min(days(catalogDays), policy.usageDays ?? catalogDays);
  const candidates: { date: PolicyDate; source: ExpiryLimit }[] = [
    { date: addDays(openingDate, count), source: count < catalogDays ? 'staff-days' : 'catalog' },
    ...(policy.manufacturerExpiry ? [{ date: addDays(policy.manufacturerExpiry, 1), source: 'manufacturer-expiry' as const }] : []),
    ...(policy.labelExpiry ? [{ date: addDays(policy.labelExpiry, 1), source: 'label-expiry' as const }] : [])];
  const boundary = candidates.reduce((a, b) => key(a.date) <= key(b.date) ? a : b);
  const expiryMs = jerusalemDayStart(boundary.date);
  const lastUsableDate = jerusalemDate(expiryMs - 1);
  const effectiveExpiry: EffectiveExpiry = { version: 2, expiryMs, openingDate, lastUsableDate,
    limitingSource: boundary.source, catalogDays, usageDaysLimit: count };
  return { datePolicy: policy, expiryPolicyVersion: 2 as const, openingDate,
    lastUsableDate, expiryMs, effectiveExpiry };
}

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' });
/** Zero choices = skipped local minute; two = repeated minute. The UI must explicitly resolve either case. */
export function possibleJerusalemInstants(value: unknown, hour: number, minute: number): number[] {
  const date = policyDate(value);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) throw new Error('Invalid clock minute');
  const start = jerusalemDayStart(date);
  const end = jerusalemDayStart(addDays(date, 1));
  const expected = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  if (end - start > 30 * 3600000) throw new Error('Unsupported local day');
  const matches: number[] = [];
  for (let at = start; at < end; at += 60000) if (clock.format(at) === expected) matches.push(at);
  return matches;
}
