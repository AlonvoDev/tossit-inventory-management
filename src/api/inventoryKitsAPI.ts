import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../services/firebase';
import { assertCurrentActor, getCurrentActor, readScopedCollection, isInventoryOnline } from './access';
import { InventoryError } from '../domain/errors';
import { parseKit, type InventoryKit } from '../features/kits/kitModel';

export async function getInventoryKits(businessId: string): Promise<InventoryKit[]> {
  const { records } = await readScopedCollection('inventoryKits', 'area', businessId);
  return records.map(parseKit);
}
/** Shared templates are management configuration; item execution still uses audited inventory APIs. */
export async function saveInventoryKit(kit: InventoryKit): Promise<InventoryKit> {
  if (!isInventoryOnline()) throw new InventoryError('unavailable', 'Kit editing requires a connection');
  const actor = await getCurrentActor();
  if (!['admin', 'manager'].includes(actor.role) || kit.businessId !== actor.businessId || (actor.role !== 'admin' && kit.area !== actor.department)) throw new InventoryError('permission-denied', 'Kit is outside management scope');
  const ref = kit.id ? doc(db, 'inventoryKits', kit.id) : doc(collection(db, 'inventoryKits'));
  const next = parseKit({ ...kit, id: ref.id, name: kit.name.trim(), revision: kit.revision + 1 });
  await runTransaction(db, async tx => {
    if (kit.revision > 0) {
      const prior = await tx.get(ref);
      assertCurrentActor(actor);
      if (!prior.exists() || prior.data().revision !== kit.revision || prior.data().businessId !== kit.businessId || prior.data().area !== kit.area) throw new InventoryError('failed-precondition', 'Kit changed on another device; reload before editing');
    }
    // A new random document needs no read of a missing resource. Rules allow only revision 1
    // on create; an accidental existing ID cannot overwrite a different revision.
    assertCurrentActor(actor);
    const { id: _id, ...data } = next; void _id;
    tx.set(ref, { ...data, updatedAt: serverTimestamp() });
  });
  assertCurrentActor(actor);
  return next;
}
