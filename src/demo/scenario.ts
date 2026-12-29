import type { DiscardReason } from '../domain/contracts';
import { calculateDateExpiry } from '../domain/datePolicy';
import { selectItems } from '../features/inventory/itemSelection';
import { parseAmount } from '../features/inventory/openItem';

export const products = [
  { name: 'מיץ לימון', days: 1 },
  { name: 'חלב סויה', days: 3 },
  { name: 'סירופ ליצ׳י', days: 7 },
] as const;

// Fixed winter dates make the same story replayable regardless of the viewer's timezone.
export const stages = [
  { time: '23:00', at: '2026-12-28T23:00:00+02:00' },
  { time: '23:20', at: '2026-12-28T23:20:00+02:00' },
  { time: '23:40', at: '2026-12-28T23:40:00+02:00' },
  { time: '08:00', at: '2026-12-29T08:00:00+02:00' },
];
export type Role = 'staff' | 'manager';
type Batch = {
  id: number; name: string; ml: number; opened: number; area: 'bar';
  expiryTime: { toMillis: () => number };
  discarded?: boolean; finished?: boolean; discardedMl?: number; reason?: DiscardReason;
};
function batch(id: number, product: number, ml: number, opened: number): Batch {
  const { name, days } = products[product];
  const { expiryMs } = calculateDateExpiry(opened, days, { version: 2 });
  return { id, name, ml, opened, area: 'bar', expiryTime: { toMillis: () => expiryMs } };
}
export function start(role: Role) {
  return {
    step: role === 'manager' ? stages.length - 1 : 0,
    items: [
      batch(1, 0, 250, Date.parse('2026-12-27T16:00:00+02:00')),
      batch(2, 1, 500, Date.parse('2026-12-25T10:00:00+02:00')),
      batch(3, 2, 750, Date.parse('2026-12-28T12:00:00+02:00')),
    ],
  };
}
type State = ReturnType<typeof start>;
export function snapshot(state: State) {
  const stage = stages[state.step];
  const now = Date.parse(stage.at);
  const open = selectItems(state.items, { mode: 'open' }, now);
  const pending = selectItems(open, { mode: 'expired' }, now);
  const discarded = selectItems(state.items, { mode: 'discarded' }, now);
  const morning = state.step === stages.length - 1;
  const lastCheck = Date.parse(stages[stages.length - 2].at);
  const overnight = morning ? pending.filter(item => item.expiryTime.toMillis() > lastCheck) : [];
  const carried = pending.filter(item => item.expiryTime.toMillis() <= lastCheck);
  return { now, open, pending, discarded, stage, morning, overnight, carried };
}
export function add(state: State, product: number, raw: string) {
  const ml = parseAmount(raw, 'ml');
  if (!ml || !Number.isInteger(product) || !products[product]) return state;
  const item = batch(state.items.length + 1, product, ml, snapshot(state).now);
  return { ...state, items: [...state.items, item] };
}
type Outcome = { action: 'finished' } | { action: 'discarded'; discardedAmount: number; reason: DiscardReason };
export function resolve(state: State, id: number, outcome: Outcome): State {
  const batch = snapshot(state).open.find(item => item.id === id);
  if (!batch) return state;
  if (outcome.action === 'discarded' && (!Number.isInteger(outcome.discardedAmount)
      || outcome.discardedAmount <= 0 || outcome.discardedAmount > batch.ml)) return state;
  const result = outcome.action === 'finished' ? { finished: true }
    : { discarded: true, discardedMl: outcome.discardedAmount, reason: outcome.reason };
  return { ...state, items: state.items.map(item => item.id === id ? { ...item, ...result } : item) };
}
