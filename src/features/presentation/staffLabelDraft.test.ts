import { describe, expect, it } from 'vitest';
import { jerusalemClock, resolveLabelOpening } from './staffLabelDraft';

// 2026-11-25 12:00 Jerusalem.
const NOW = Date.UTC(2026, 10, 25, 10, 0);
const none = { hour: '', minute: '', choice: null };

describe('resolveLabelOpening (V2-1): explicit opening instant, nothing assumed', () => {
  it('a label dated today is an opening now (the form keeps its captured instant)', () => {
    expect(resolveLabelOpening({ year: 2026, month: 11, day: 25 }, none, NOW)).toEqual({ kind: 'today' });
  });

  it('a future date is refused', () => {
    expect(resolveLabelOpening({ year: 2026, month: 11, day: 26 }, none, NOW)).toEqual({ kind: 'future' });
  });

  it('an earlier date without a time stays unresolved (no midnight, no current time)', () => {
    expect(resolveLabelOpening({ year: 2026, month: 11, day: 24 }, none, NOW)).toEqual({ kind: 'historical', status: 'missing-time' });
    expect(resolveLabelOpening({ year: 2026, month: 11, day: 24 }, { hour: '18', minute: '', choice: null }, NOW)).toEqual({ kind: 'historical', status: 'missing-time' });
  });

  it.each([['24', '00'], ['18', '60'], ['a', '10']])('invalid time %s:%s', (hour, minute) => {
    expect(resolveLabelOpening({ year: 2026, month: 11, day: 24 }, { hour, minute, choice: null }, NOW)).toEqual({ kind: 'historical', status: 'invalid-time' });
  });

  it('an earlier date with a time resolves to that Jerusalem instant (UTC+2 in November)', () => {
    const r = resolveLabelOpening({ year: 2026, month: 11, day: 24 }, { hour: '18', minute: '30', choice: null }, NOW);
    expect(r).toMatchObject({ kind: 'historical', status: 'resolved', openedAtMs: Date.UTC(2026, 10, 24, 16, 30) });
  });

  it('a skipped DST minute (spring forward) has no instant and needs another time', () => {
    const r = resolveLabelOpening({ year: 2026, month: 3, day: 27 }, { hour: '02', minute: '30', choice: null }, NOW);
    expect(r).toEqual({ kind: 'historical', status: 'skipped' });
  });

  it('a repeated DST minute (fall back) needs an explicit choice; the first is never taken by default', () => {
    const date = { year: 2026, month: 10, day: 25 };
    const ambiguous = resolveLabelOpening(date, { hour: '01', minute: '30', choice: null }, NOW);
    expect(ambiguous).toMatchObject({ kind: 'historical', status: 'ambiguous' });
    const instants = (ambiguous as { instants: number[] }).instants;
    expect(instants).toHaveLength(2);
    expect(instants[1] - instants[0]).toBe(3600000);
    expect(jerusalemClock(instants[0])).not.toBe(jerusalemClock(instants[1])); // shown with different offsets
    expect(resolveLabelOpening(date, { hour: '01', minute: '30', choice: 1 }, NOW)).toMatchObject({ status: 'resolved', openedAtMs: instants[1] });
  });

  it('yesterday late evening, entered just after midnight, resolves to the explicit instant', () => {
    const later = Date.UTC(2026, 10, 25, 0, 30); // 02:30 on 25.11 in Jerusalem
    expect(resolveLabelOpening({ year: 2026, month: 11, day: 24 }, { hour: '23', minute: '59', choice: null }, later)).toMatchObject({ status: 'resolved' });
  });
});
