import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp, type Firestore } from 'firebase/firestore';
const state = vi.hoisted(() => ({ db: undefined as unknown as Firestore, uid: 'admin' }));
vi.mock('../../services/firebase', () => ({ get db() { return state.db; }, auth: { get currentUser() { return { uid: state.uid }; } } }));
import { getInventoryKits, saveInventoryKit } from '../../api/inventoryKitsAPI';
import { offlineStore } from '../../offline/storage';
let env: RulesTestEnvironment;
const template = () => ({ id: '', name: 'קיט בוקר', businessId: 'a', area: 'bar' as const, revision: 0, entries: [{ productId: 'mint', quantity: 450, usageDays: 2 }] });
function as(uid: string) { state.uid = uid; state.db = env.authenticatedContext(uid).firestore() as unknown as Firestore; }
beforeAll(async () => {
  if (!process.env.FIRESTORE_EMULATOR_HOST) throw Error('Emulator required');
  env = await initializeTestEnvironment({ projectId: 'demo-tossit-auth', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
afterAll(async () => { await offlineStore.close(); await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async context => {
    for (const [uid, role, department, businessId] of [['admin', 'admin', 'bar', 'a'], ['manager', 'manager', 'bar', 'a'], ['staff', 'staff', 'bar', 'a'], ['kitchen', 'manager', 'kitchen', 'a'], ['other', 'admin', 'bar', 'b']]) await setDoc(doc(context.firestore(), 'users', uid), { role, department, businessId, email: `${uid}@example.test`, fullName: uid, isOnShift: true });
  }); as('admin');
});
it('saves and reads scoped shared templates, with revision conflict detection', async () => {
  const first = await saveInventoryKit(template());
  expect(first).toMatchObject({ revision: 1, name: 'קיט בוקר' });
  as('manager'); expect(await getInventoryKits('a')).toEqual([first]);
  const updated = await saveInventoryKit({ ...first, name: 'בוקר מעודכן' }); expect(updated.revision).toBe(2);
  await expect(saveInventoryKit(first)).rejects.toMatchObject({ code: 'failed-precondition' });
});
it('allows staff reads but rejects both API and direct template writes', async () => {
  const first = await saveInventoryKit(template()); as('staff');
  expect(await getInventoryKits('a')).toEqual([first]);
  await expect(saveInventoryKit({ ...first, name: 'forged' })).rejects.toMatchObject({ code: 'permission-denied' });
  await expect(updateDoc(doc(state.db, 'inventoryKits', first.id), { name: 'forged', revision: 2, updatedAt: serverTimestamp() })).rejects.toMatchObject({ code: 'permission-denied' });
});
it('refuses other business/department reads and writes, including an admin from another business', async () => {
  const first = await saveInventoryKit(template());
  for (const uid of ['kitchen', 'other']) {
    as(uid);
    await expect(getDoc(doc(state.db, 'inventoryKits', first.id))).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(saveInventoryKit(first)).rejects.toMatchObject({ code: 'permission-denied' });
  }
});
it('blocks malformed top-level documents and prevents changing a product measurement unit', async () => {
  await expect(setDoc(doc(state.db, 'inventoryKits', 'bad-kit'), { name: 'x', businessId: 'a', area: 'bar', revision: 1, entries: [], updatedAt: serverTimestamp() })).rejects.toMatchObject({ code: 'permission-denied' });
  await setDoc(doc(state.db, 'products/mint'), { name: 'נענע', businessId: 'a', area: 'bar', type: 'kg', shelfLifeDays: 3 });
  await expect(updateDoc(doc(state.db, 'products/mint'), { type: 'ml' })).rejects.toMatchObject({ code: 'permission-denied' });
});
