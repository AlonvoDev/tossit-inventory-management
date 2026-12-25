import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { calculateDateExpiry, datePolicyKey, parseDatePolicy, parseEffectiveExpiry } from './datePolicy';
import { HostingError } from './hosting/http';

const department = (value: unknown) => value === 'bar' || value === 'בר' ? 'bar' : value === 'kitchen' || value === 'מטבח' ? 'kitchen' : null;
const textId = (v: unknown): v is string => typeof v === 'string' && !!v.trim() && v.length <= 128 && !v.includes('/');
const fail = (code: string): never => { throw new HostingError(code); };

/** Admin SDK writer: caller cannot supply identity, product fields, an offset or an expiry instant. */
export async function openDatedInventoryItem(uid: string | null, raw: unknown) {
  if (!uid) return fail('unauthenticated');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fail('invalid-argument');
  const r = raw as Record<string, unknown>;
  if (Object.keys(r).some(k => !['expectedActorUid', 'expectedBusinessId', 'catalogFingerprint', 'input'].includes(k))
      || r.expectedActorUid !== uid || !textId(r.expectedBusinessId)
      || typeof r.catalogFingerprint !== 'string' || r.catalogFingerprint.length > 4096
      || !r.input || typeof r.input !== 'object' || Array.isArray(r.input)) return fail('invalid-argument');
  const i = r.input as Record<string, unknown>;
  if (Object.keys(i).some(k => !['operationId', 'productId', 'amount', 'openedAtMs', 'fridgeId', 'datePolicy'].includes(k))
      || typeof i.operationId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(i.operationId)
      || !textId(i.productId) || (i.fridgeId !== undefined && !textId(i.fridgeId))
      || typeof i.amount !== 'number' || !Number.isFinite(i.amount) || i.amount <= 0
      || typeof i.openedAtMs !== 'number' || !Number.isSafeInteger(i.openedAtMs) || i.openedAtMs > Date.now()) return fail('invalid-argument');
  let policy;
  try { policy = parseDatePolicy(i.datePolicy); } catch { return fail('invalid-argument'); }
  // Detach from caller mutation across transaction awaits.
  const input = { operationId: i.operationId, productId: i.productId, amount: i.amount, openedAtMs: i.openedAtMs,
    ...(i.fridgeId ? { fridgeId: i.fridgeId as string } : {}), datePolicy: policy };
  const expectedBusinessId = r.expectedBusinessId;
  const expectedCatalog = r.catalogFingerprint;
  const db = getFirestore();
  return db.runTransaction(async transaction => {
    const profile = (await transaction.get(db.doc(`users/${uid}`))).data();
    if (!profile || profile.isActive === false || profile.businessId !== expectedBusinessId
        || !['admin', 'manager', 'staff'].includes(profile.role)) return fail('permission-denied');
    const ref = db.doc(`items/${input.operationId}`);
    const existing = await transaction.get(ref);
    const receipt = { operationId: input.operationId, itemId: input.operationId, state: 'synced' as const };
    if (existing.exists) {
      const prior = existing.data()!;
      if (prior.userId !== uid || prior.businessId !== profile.businessId) return fail('permission-denied');
      if (prior.expiryPolicyVersion !== 2 || prior.productId !== input.productId || prior.amount !== input.amount
          || prior.openingTime?.toMillis() !== input.openedAtMs || prior.fridgeId !== input.fridgeId
          || datePolicyKey(prior.datePolicy) !== datePolicyKey(policy)) return fail('already-exists');
      return { ...receipt, effectiveExpiry: parseEffectiveExpiry(prior.effectiveExpiry) }; // Preserve original policy on retry.
    }
    const product = (await transaction.get(db.doc(`products/${input.productId}`))).data();
    if (!product) return fail('not-found');
    const area = department(product.area);
    if (!area || product.businessId !== profile.businessId || (profile.role !== 'admin' && department(profile.department) !== area)
        || (profile.role === 'staff' && profile.isOnShift !== true)) return fail('permission-denied');
    if (typeof product.name !== 'string' || !product.name.trim() || !['kg', 'units', 'ml'].includes(product.type)
        || (product.type !== 'kg' && !Number.isSafeInteger(input.amount))) return fail('invalid-argument');
    const fridge = input.fridgeId ? (await transaction.get(db.doc(`fridges/${input.fridgeId}`))).data() : undefined;
    if (input.fridgeId && (!fridge || fridge.businessId !== profile.businessId || department(fridge.department) !== area)) return fail('permission-denied');
    const fingerprint = JSON.stringify([input.productId, product.businessId, area, product.name, product.type,
      product.shelfLifeDays, product.fridgeId ?? null, input.fridgeId ?? null, fridge?.businessId ?? null, department(fridge?.department)]);
    if (fingerprint !== expectedCatalog) return fail('failed-precondition');
    let calculated;
    try { calculated = calculateDateExpiry(input.openedAtMs, product.shelfLifeDays, policy); } catch { return fail('invalid-argument'); }
    const { expiryMs, ...evidence } = calculated;
    transaction.create(ref, { productId: input.productId, productName: product.name, type: product.type, amount: input.amount,
      openingTime: Timestamp.fromMillis(input.openedAtMs), expiryTime: Timestamp.fromMillis(expiryMs),
      userId: uid, businessId: profile.businessId, area, isThrown: false, discarded: false, finished: false,
      ...evidence, ...(input.fridgeId ? { fridgeId: input.fridgeId } : {}) });
    return { ...receipt, effectiveExpiry: calculated.effectiveExpiry };
  });
}
