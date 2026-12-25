import type { QueueStore, OfflineScope } from '../../offline/queueStore';
import type { UserProfile } from '../../types/UserProfile';
import type { WriteReceipt } from '../../domain/contracts';
import { parseKitRun, type KitRun, type RunRow } from './kitModel';

export const runCacheKey = (department: string) => `kit-run-v1:${department}`;
interface RunDependencies {
  store: Pick<QueueStore, 'compareAndSetCache' | 'getCache' | 'list'>;
  actor(): UserProfile | null;
  open(input: Extract<RunRow['command'], { kind: 'open' }>['input']): Promise<WriteReceipt>;
  close(input: Extract<RunRow['command'], { kind: 'close' }>['input']): Promise<WriteReceipt>;
  retry(id: string): Promise<void>;
}
export interface RowResult { operationId: string; state: 'pending' | 'synced' | 'failed'; error?: string; errorCode?: string }
const same = (actor: UserProfile | null, scope: OfflineScope, department: string) => actor && actor.uid === scope.uid && actor.businessId === scope.businessId && actor.isActive !== false && (actor.role === 'admin' || actor.department === department);
/** A durable frozen manifest precedes every write. Resuming never regenerates row IDs/times. */
export function createKitRunner(deps: RunDependencies) {
  let busy = false;
  return {
    async save(candidate: KitRun) {
      const run = parseKitRun(candidate);
      if (!same(deps.actor(), run, run.department)) throw Error('החשבון או המחלקה השתנו');
      const prior = await deps.store.getCache(run, runCacheKey(run.department));
      if (prior || !await deps.store.compareAndSetCache(run, runCacheKey(run.department), prior, run)) throw Error('יש להשלים או לסיים את הרשימה הקודמת');
    },
    async finish(run: KitRun) {
      if (!same(deps.actor(), run, run.department)) throw Error('החשבון או המחלקה השתנו');
      if (!await deps.store.compareAndSetCache(run, runCacheKey(run.department), run, null)) throw Error('רשימת העבודה השתנתה בלשונית אחרת; יש לטעון מחדש');
    },
    async execute(candidate: KitRun, report: (result: RowResult) => void) {
      if (busy) return;
      const run = parseKitRun(candidate);
      busy = true;
      try {
        const persisted = await deps.store.getCache<KitRun>(run, runCacheKey(run.department));
        if (!persisted || JSON.stringify(persisted) !== JSON.stringify(run)) throw Error('הרשימה לא נשמרה במכשיר; לא נשלחו פעולות');
        // Keep a small bounded pipeline. The existing durable queue owns leases and server replay.
        let next = 0;
        const work = async () => {
          while (next < run.rows.length) {
            const row = run.rows[next++];
            if (!same(deps.actor(), run, run.department)) return;
            const id = row.command.input.operationId;
            try {
              const prior = (await deps.store.list(run)).find(op => op.operationId === id);
              if (!same(deps.actor(), run, run.department)) return;
              if (prior?.state === 'failed') await deps.retry(id);
              if (!same(deps.actor(), run, run.department)) return;
              const receipt = row.command.kind === 'open' ? await deps.open(row.command.input) : await deps.close(row.command.input);
              if (same(deps.actor(), run, run.department)) report({ operationId: id, state: receipt.state });
            } catch (error) {
              if (same(deps.actor(), run, run.department)) report({ operationId: id, state: 'failed', error: error instanceof Error ? error.message : 'הפעולה נכשלה', errorCode: String((error as { code?: string })?.code ?? '') });
            }
          }
        };
        await Promise.all(Array.from({ length: Math.min(4, run.rows.length) }, work));
      } finally { busy = false; }
    },
  };
}
