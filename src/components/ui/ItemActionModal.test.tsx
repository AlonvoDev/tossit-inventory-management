import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ItemActionModal } from './ItemActionModal';

const base = { open: true, onClose: vi.fn(), itemName: 'נענע', itemAmount: 0.5, itemType: 'kg' as const };

describe('ItemActionModal', () => {
  it('is a labelled dialog whose choices are large touch targets', () => {
    render(<ItemActionModal {...base} onConfirm={vi.fn()} />);
    expect(screen.getByRole('dialog', { name: /עדכון מצב פריט/ })).toBeInTheDocument();
    for (const name of [/^נגמר/, /^נזרק/]) {
      const label = screen.getByRole('radio', { name }).closest('label') as HTMLElement;
      expect(getComputedStyle(label).minHeight).toBe('56px');
    }
  });

  it('requires a reason and amount for discard and confirms with exact values', async () => {
    const onConfirm = vi.fn();
    render(<ItemActionModal {...base} onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole('radio', { name: /^נזרק/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'כמות שנזרקה' }), { target: { value: '0.3' } });
    await userEvent.click(screen.getByRole('button', { name: 'סמן כנזרק' }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText('יש לבחור סיבת זריקה')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'נפגם' }));
    await userEvent.click(screen.getByRole('button', { name: 'סמן כנזרק' }));
    expect(onConfirm).toHaveBeenCalledWith({ action: 'discarded', discardedAmount: 0.3, reason: 'damaged' });
  });

  it('blocks closing and repeated confirmation while sending', async () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(<ItemActionModal {...base} onClose={onClose} onConfirm={onConfirm} loading />);
    expect(screen.getByRole('button', { name: /שולח/ })).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
  });

  describe('expired items need an explicit choice', () => {
    const expired = { ...base, expiredSince: 'לפני 5 שעות' };

    it('says the item expired, preselects nothing and cannot be confirmed', async () => {
      const onConfirm = vi.fn();
      render(<ItemActionModal {...expired} onConfirm={onConfirm} />);
      expect(screen.getByText('פג תוקף לפני 5 שעות')).toBeInTheDocument();
      for (const radio of screen.getAllByRole('radio')) expect(radio).not.toBeChecked();
      const confirm = screen.getByRole('button', { name: 'בחר נגמר או נזרק' });
      expect(confirm).toBeDisabled();
      fireEvent.click(confirm);
      expect(onConfirm).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('radio', { name: /^נגמר/ }));
      await userEvent.click(screen.getByRole('button', { name: 'סמן כנגמר' }));
      expect(onConfirm.mock.calls).toEqual([[{ action: 'finished' }]]);
    });

    it('prefills the expired reason for a discard', async () => {
      const onConfirm = vi.fn();
      render(<ItemActionModal {...expired} onConfirm={onConfirm} />);
      await userEvent.click(screen.getByRole('radio', { name: /^נזרק/ }));
      expect(screen.getByRole('radio', { name: 'פג תוקף' })).toBeChecked();
      await userEvent.click(screen.getByRole('button', { name: 'סמן כנזרק' }));
      expect(onConfirm).toHaveBeenCalledWith({ action: 'discarded', discardedAmount: 0.5, reason: 'expired' });
    });

    it('keeps an edited reason and amount through a failed send and a change of action', async () => {
      const onConfirm = vi.fn();
      const { rerender } = render(<ItemActionModal {...expired} onConfirm={onConfirm} />);
      await userEvent.click(screen.getByRole('radio', { name: /^נזרק/ }));
      await userEvent.click(screen.getByRole('radio', { name: 'נפגם' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'כמות שנזרקה' }), { target: { value: '0.2' } });
      rerender(<ItemActionModal {...expired} onConfirm={onConfirm} loading />);
      rerender(<ItemActionModal {...expired} onConfirm={onConfirm} error="השליחה לא הושלמה" />);
      await userEvent.click(screen.getByRole('radio', { name: /^נגמר/ }));
      await userEvent.click(screen.getByRole('radio', { name: /^נזרק/ }));
      await userEvent.click(screen.getByRole('button', { name: 'סמן כנזרק' }));
      expect(onConfirm).toHaveBeenCalledWith({ action: 'discarded', discardedAmount: 0.2, reason: 'damaged' });
    });

    it('drops the preselected action, but not a chosen one, if the item expires while the dialog is open', async () => {
      const { rerender } = render(<ItemActionModal {...base} onConfirm={vi.fn()} />);
      expect(screen.getByRole('radio', { name: /^נגמר/ })).toBeChecked();
      rerender(<ItemActionModal {...expired} onConfirm={vi.fn()} />);
      expect(screen.getByRole('radio', { name: /^נגמר/ })).not.toBeChecked();
      await userEvent.click(screen.getByRole('radio', { name: /^נגמר/ }));
      rerender(<ItemActionModal {...base} onConfirm={vi.fn()} />);
      rerender(<ItemActionModal {...expired} onConfirm={vi.fn()} />);
      expect(screen.getByRole('radio', { name: /^נגמר/ })).toBeChecked();
    });
  });

  it('keeps the preselected "finished" for items in date and marks it as not explicitly chosen', async () => {
    const onConfirm = vi.fn();
    render(<ItemActionModal {...base} onConfirm={onConfirm} />);
    await userEvent.click(screen.getByRole('button', { name: 'סמן כנגמר' }));
    expect(onConfirm).toHaveBeenCalledWith({ action: 'finished', defaulted: true });
  });
});
