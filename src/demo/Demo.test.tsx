import { describe, expect, it } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Demo } from './Demo';
import { add, resolve, snapshot, start } from './scenario';

describe('standalone portfolio demo', () => {
  it('escalates only unresolved items and clears the simulated session', async () => {
    const user = userEvent.setup();
    render(<Demo />);
    const click = async (name: RegExp) => user.click(await screen.findByRole('button', { name }));
    await click(/כניסה כעובד/);
    expect(screen.getByRole('status')).toHaveTextContent('2');
    await click(/נגמר \/ נזרק — מיץ לימון/);
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('button', { name: 'בחר נגמר או נזרק' })).toBeDisabled();
    await user.click(dialog.getByRole('radio', { name: /^נזרק/ }));
    const amount = dialog.getByRole('textbox', { name: 'כמות שנזרקה' });
    await user.clear(amount);
    await user.type(amount, '75');
    await user.click(dialog.getByRole('button', { name: 'סמן כנזרק' }));
    await click(/לבדיקה הבאה/);
    expect(screen.getByRole('status')).toHaveTextContent('1');
    await click(/מעבר לסיכום/);
    expect(screen.getByText(/נזרקו במשמרת 75/)).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('1');
    await click(/איפוס הדמו/);
    await click(/כניסה כמנהל/);
    expect(screen.getByRole('status')).toHaveTextContent('2');
    expect(screen.getByText(/נזרקו במשמרת 0/)).toBeVisible();
  });
  it('applies the Jerusalem day boundary and distinguishes new batches of the same product', () => {
    const initial = start('staff');
    expect(add(initial, 0, '-5')).toBe(initial);
    const state = add(initial, 0, '150');
    expect(snapshot(state).pending).toHaveLength(2);
    const morning = snapshot({ ...state, step: 3 });
    expect(morning.carried.map(item => item.id)).toEqual([1, 2]);
    expect(morning.overnight.map(item => item.id)).toEqual([4]);
    expect(morning.pending.map(item => item.id)).toEqual([1, 2, 4]);
  });
  it('does not count finished products as waste or re-close a batch', () => {
    const state = resolve(resolve(start('staff'), 1, { action: 'finished' }), 1, { action: 'discarded', discardedAmount: 50, reason: 'expired' });
    expect(snapshot(state).discarded).toHaveLength(0);
    expect(snapshot(resolve(state, 2, { action: 'discarded', discardedAmount: 500, reason: 'expired' })).pending).toHaveLength(0);
  });
});
