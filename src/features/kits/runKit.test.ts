import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createQueueStore, type QueueStore } from '../../offline/queueStore';
import { createKitRunner, runCacheKey } from './runKit';
import type { KitRun } from './kitModel';
import type { WriteReceipt } from '../../domain/contracts';
import type { UserProfile } from '../../types/UserProfile';
let store: QueueStore;
let actor: UserProfile | null;
const profile: UserProfile = { uid: 'u', businessId: 'a', role: 'staff', department: 'bar', fullName: 'עובד', email: 'u@example.test', isOnShift: true };
const manifest = (): KitRun => ({ version: 1, uid: 'u', businessId: 'a', department: 'bar', kind: 'open', rows: [1, 2, 3, 4, 5, 6].map(n => ({ label: `מוצר ${n}`, unit: 'kg', command: { kind: 'open', input: { operationId: `open-row-${n}`, productId: `product-${n}`, amount: 0.45, openedAtMs: 1700000000000, datePolicy: { version: 2, usageDays: 2 } } } })) });
beforeEach(() => { store = createQueueStore(`kit-test-${crypto.randomUUID()}`); actor = profile; });
afterEach(async () => { await store.close(); });
function setup(send: (input: { operationId: string }) => Promise<WriteReceipt> = async input => ({ operationId: input.operationId, itemId: input.operationId, state: 'synced' })) {
  const open = vi.fn(send);
  return { open, runner: createKitRunner({ store, actor: () => actor, open, close: vi.fn(), retry: vi.fn() }) };
}
describe('durable bounded kit execution', () => {
  it('refuses all writes before the immutable manifest is durably saved', async () => {
    const { runner, open } = setup();
    await expect(runner.execute(manifest(), vi.fn())).rejects.toThrow('לא נשמרה');
    expect(open).not.toHaveBeenCalled();
  });
  it('keeps exact IDs, quantities and timestamps across a new runner/reload and failed rows', async () => {
    const run = manifest();
    const first = setup(vi.fn(async () => { throw Error('lost acknowledgement'); }));
    await first.runner.save(run); const report = vi.fn(); await first.runner.execute(run, report);
    expect(report).toHaveBeenCalledTimes(6);
    expect(report.mock.calls.every(([result]) => result.state === 'failed')).toBe(true);
    const restored = await store.getCache<KitRun>(profile, runCacheKey('bar'));
    const second = setup(); await second.runner.execute(restored!, vi.fn());
    expect(first.open.mock.calls.map(call => call[0])).toEqual(second.open.mock.calls.map(call => call[0]));
    expect(restored).toEqual(run);
  });
  it('stops scheduling new rows after an account switch and never exposes reports to the next user', async () => {
    const run = manifest(); const report = vi.fn();
    const { runner, open } = setup(vi.fn(async input => { actor = { ...profile, uid: 'other' }; return { operationId: input.operationId, itemId: input.operationId, state: 'pending' as const }; }));
    await runner.save(run); await runner.execute(run, report);
    expect(open.mock.calls.length).toBeLessThanOrEqual(4); expect(report).not.toHaveBeenCalled();
    expect(await store.getCache({ ...profile, uid: 'other' }, runCacheKey('bar'))).toBeUndefined();
  });
  it('does not overwrite an unfinished list, and prevents a second concurrent click', async () => {
    const run = manifest(); let finish!: () => void;
    const gate = new Promise<void>(resolve => { finish = resolve; });
    const { runner, open } = setup(vi.fn(async input => { await gate; return { operationId: input.operationId, itemId: input.operationId, state: 'pending' as const }; }));
    await runner.save(run); await expect(runner.save(run)).rejects.toThrow('הקודמת');
    const first = runner.execute(run, vi.fn()); await new Promise(resolve => setTimeout(resolve, 20));
    await runner.execute(run, vi.fn()); finish(); await first;
    expect(open).toHaveBeenCalledTimes(6);
  });
});

it('two tabs cannot overwrite each other’s unfinished manifests', async () => {
  const first = setup(), second = setup();
  const a = manifest(), b = manifest(); b.rows[0].command.input.operationId = 'other-opening-1';
  const outcomes = await Promise.allSettled([first.runner.save(a), second.runner.save(b)]);
  expect(outcomes.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  const saved = await store.getCache<KitRun>(profile, runCacheKey('bar'));
  expect([a, b]).toContainEqual(saved);
});

it('a stale dialog cannot finish and erase a newer list from another tab', async () => {
  const first = setup(), second = setup(); const a = manifest(), b = manifest(); b.rows[0].command.input.operationId = 'newer-opening-1';
  await first.runner.save(a); await first.runner.finish(a); await second.runner.save(b);
  await expect(first.runner.finish(a)).rejects.toThrow('בלשונית אחרת');
  expect(await store.getCache(profile, runCacheKey('bar'))).toEqual(b);
});
