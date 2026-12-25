import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
const state = vi.hoisted(() => ({ profile: { uid: 'u', businessId: 'a', role: 'admin', department: 'bar', isOnShift: true }, offline: false, flag: true,
  products: [{ id: 'mint', productId: 'P01', name: 'נענע', businessId: 'a', area: 'bar', type: 'kg', shelfLifeDays: 3 }],
  templates: [{ id: 'morning', name: 'בוקר', businessId: 'a', area: 'bar', revision: 1, entries: [{ productId: 'mint', quantity: 450, usageDays: 2 }] }],
  items: [] as unknown[], cache: null as unknown,
  open: vi.fn(), close: vi.fn(), save: vi.fn() }));
vi.mock('../../context/AuthContext', () => ({ useAuth: () => ({ profile: state.profile, isOffline: state.offline }) }));
vi.mock('../../offline/OfflineProvider', () => ({ useOffline: () => ({ operations: [] }) }));
vi.mock('../../api/productsAPI', () => ({ getBusinessProducts: async () => state.products }));
vi.mock('../../api/inventoryKitsAPI', () => ({ getInventoryKits: async () => state.templates, saveInventoryKit: (...args: unknown[]) => state.save(...args) }));
vi.mock('../../api/firestoreAPI', () => ({ getBusinessItems: async () => state.items }));
vi.mock('../../api/inventoryOperations', () => ({ isDatePolicyPersistenceEnabled: () => state.flag, openInventoryItem: (...args: unknown[]) => state.open(...args), closeInventoryItem: (...args: unknown[]) => state.close(...args), retrySyncOperation: vi.fn() }));
vi.mock('../../offline/runtime', () => ({ getOfflineActor: () => state.profile }));
vi.mock('../../offline/storage', () => ({ offlineStore: { getCache: async () => state.cache, compareAndSetCache: async (_scope: unknown, _name: unknown, expected: unknown, value: unknown) => { if (JSON.stringify(state.cache) !== JSON.stringify(expected)) return false; state.cache = value; return true; }, putCache: async (_scope: unknown, _name: unknown, value: unknown) => { state.cache = value; }, list: async () => [] } }));
import ChecklistKits from './ChecklistKits';
beforeEach(() => { state.cache = null; state.offline = false; state.flag = true; state.profile.role = 'admin'; state.profile.isOnShift = true; state.open.mockReset(); state.close.mockReset(); });
async function show() {
  const user = userEvent.setup(); render(<ChecklistKits department="bar" />);
  await user.click(screen.getByRole('button', { name: 'פתיחה בצ׳ק ליסט' })); await screen.findByLabelText('כמות נענע'); return user;
}
describe('checklist UI', () => {
  it('permits exact fractional kg input and +/− days while preserving a retry manifest', async () => {
    const user = await show();
    await user.click(screen.getByRole('combobox', { name: 'יחידת משקל נענע' })); await user.click(screen.getByRole('option', { name: 'ק״ג' }));
    const amount = screen.getByLabelText('כמות נענע'); await user.clear(amount); await user.type(amount, '0.45');
    await user.click(screen.getByRole('button', { name: 'הפחת יום נענע' }));
    state.open.mockRejectedValueOnce(Error('network'));
    await user.click(screen.getByRole('button', { name: 'פתח 1 מוצרים' }));
    await screen.findByText(/נכשל —/);
    const first = state.open.mock.calls[0][0]; expect(first).toMatchObject({ amount: 0.45, datePolicy: { version: 2, usageDays: 1 } });
    state.open.mockImplementation(async input => ({ operationId: input.operationId, itemId: input.operationId, state: 'pending' }));
    await user.click(screen.getByRole('button', { name: 'המשך / נסה שוב' })); await screen.findByText('נשמר במכשיר וממתין לשליחה');
    expect(state.open.mock.calls[1][0]).toEqual(first);
  });
  it('blocks dismissal during a request and permits closing after the receipt', async () => {
    const user = await show(); let resolve!: (value: unknown) => void;
    state.open.mockReturnValue(new Promise(done => { resolve = done; }));
    await user.click(screen.getByRole('button', { name: 'פתח 1 מוצרים' }));
    expect(screen.getByRole('button', { name: 'סגירה' })).toBeDisabled(); await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeVisible();
    await waitFor(() => expect(state.open).toHaveBeenCalledTimes(1));
    await act(async () => resolve({ operationId: state.open.mock.calls[0][0].operationId, itemId: 'x', state: 'synced' }));
    await screen.findByText('נשמר בשרת'); await user.click(screen.getByRole('button', { name: 'סגירה' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('cannot send an invalid amount, and does not offer staff template edits', async () => {
    state.profile.role = 'staff'; await show();
    expect(screen.queryByRole('button', { name: 'עריכת קיט' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('כמות נענע'), { target: { value: '0.45' } }); // grams must be whole
    expect(screen.getByRole('button', { name: 'פתח 1 מוצרים' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'פתח 1 מוצרים' })); expect(state.open).not.toHaveBeenCalled();
  });
  it('keeps date-policy kits disabled while the release flag is off', async () => {
    state.flag = false; await show();
    expect(screen.getByRole('button', { name: 'פתח 1 מוצרים' })).toBeDisabled(); expect(state.open).not.toHaveBeenCalled();
  });
});
