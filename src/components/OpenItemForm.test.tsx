import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Product } from '../types/Product';
import type { Fridge } from '../types/Fridge';

const api = vi.hoisted(() => ({
  getBusinessProducts: vi.fn(),
  getBusinessFridges: vi.fn(),
  openInventoryItem: vi.fn(),
  datePolicyEnabled: false,
}));
vi.mock('../api/productsAPI', () => ({ getBusinessProducts: api.getBusinessProducts }));
vi.mock('../api/fridgesAPI', () => ({ getBusinessFridges: api.getBusinessFridges }));
vi.mock('../api/inventoryOperations', () => ({ openInventoryItem: api.openInventoryItem, isDatePolicyPersistenceEnabled: () => api.datePolicyEnabled }));
const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth.current }));

import OpenItemForm from './OpenItemForm';

const products: Product[] = [
  { id: 'p-kg', productId: 'P001', name: 'עוף', shelfLifeDays: 2, type: 'kg', area: 'kitchen', businessId: 'b1', fridgeId: 'f-k' },
  { id: 'p-u', productId: 'P002', name: 'ביצים', shelfLifeDays: 7, type: 'units', area: 'kitchen', businessId: 'b1' },
  { id: 'p-bar', productId: 'P003', name: 'לימון', shelfLifeDays: 3, type: 'units', area: 'bar', businessId: 'b1' },
];
const fridges: Fridge[] = [
  { id: 'f-k', name: 'מקרר מטבח', department: 'kitchen', businessId: 'b1' },
  { id: 'f-b', name: 'מקרר בר', department: 'bar', businessId: 'b1' },
];

const as = (role: string, isOnShift: boolean, isOffline = false) => {
  auth.current = { businessId: 'b1', role, isOnShift, isOffline };
};

const pick = async (name: RegExp) => {
  await userEvent.click(screen.getByRole('combobox', { name: 'מוצר' }));
  await userEvent.click(await screen.findByRole('option', { name }));
};
const amount = () => screen.getByRole('textbox', { name: 'כמות' });
const submit = () => screen.getByRole('button', { name: 'פתח פריט' });

describe('OpenItemForm', () => {
  beforeEach(() => {
    for (const fn of [api.getBusinessProducts, api.getBusinessFridges, api.openInventoryItem]) fn.mockReset();
    api.datePolicyEnabled = false;
    api.getBusinessProducts.mockResolvedValue(products);
    api.getBusinessFridges.mockResolvedValue(fridges);
    vi.spyOn(crypto, 'randomUUID').mockReturnValueOnce('11111111-aaaa-bbbb-cccc-000000000001').mockReturnValueOnce('22222222-aaaa-bbbb-cccc-000000000002');
  });

  it('keeps products usable without an offline fridge cache', async () => {
    as('staff', true, true);
    api.getBusinessFridges.mockRejectedValue({ code: 'unavailable' });
    render(<OpenItemForm department="kitchen" />);
    await screen.findByText(/אפשר לפתוח פריט ללא מקרר/);
    await pick(/עוף/);
    expect(submit()).toBeEnabled();
  });

  it('recovers a missing product cache on reconnect without reopening', async () => {
    as('staff', true, true);
    api.getBusinessProducts.mockRejectedValueOnce({ code: 'unavailable' });
    const view = render(<OpenItemForm department="kitchen" />);
    await screen.findByText(/רשימת המוצרים אינה זמינה/);
    as('staff', true);
    view.rerender(<OpenItemForm department="kitchen" />);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'מוצר' })).toBeEnabled());
    await pick(/עוף/);
    expect(api.getBusinessProducts).toHaveBeenCalledTimes(2);
  });

  it('offers only the department catalog and fridges', async () => {
    as('staff', true);
    render(<OpenItemForm department="kitchen" />);
    await userEvent.click(await screen.findByRole('combobox', { name: 'מוצר' }));
    const list = await screen.findByRole('listbox');
    expect(within(list).getByText(/עוף/)).toBeInTheDocument();
    expect(within(list).queryByText(/לימון/)).not.toBeInTheDocument();
  });

  it('opens 0.5 kg with the product fridge preselected and reports a synced receipt with expiry', async () => {
    as('staff', true);
    api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'synced' });
    const onItemAdded = vi.fn();
    render(<OpenItemForm department="kitchen" onItemAdded={onItemAdded} />);
    await pick(/עוף/);
    fireEvent.change(amount(), { target: { value: '0.5' } });
    await userEvent.click(submit());
    await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(1));
    const input = api.openInventoryItem.mock.calls[0][0];
    expect(input).toMatchObject({ operationId: '11111111-aaaa-bbbb-cccc-000000000001', productId: 'p-kg', amount: 0.5, fridgeId: 'f-k' });
    expect(typeof input.openedAtMs).toBe('number');
    expect(input).not.toHaveProperty('businessId');
    expect(input).not.toHaveProperty('userId');
    expect(await screen.findByText(/"עוף" נפתח. תוקף עד/)).toBeInTheDocument();
    expect(onItemAdded).toHaveBeenCalled();
  });

  describe('V2: staff-label date draft is presentation-only until C1', () => {
    const confirmDraft = async () => {
      await userEvent.click(screen.getByRole('button', { name: /תאריך מתווית צוות/ }));
      for (const [name, value] of [['יום', '25'], ['חודש', '11'], ['שנה', '2026'], ['ימי שימוש (+N)', '2']]) {
        fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
      }
      await userEvent.click(screen.getByRole('button', { name: 'אישור טיוטה' }));
      expect(screen.getByRole('button', { name: /טיוטה מאושרת/ })).toBeInTheDocument();
    };

    it('the opening payload is exactly the existing contract; the notice says the label date was not saved', async () => {
      as('staff', true);
      api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'synced' });
      render(<OpenItemForm department="kitchen" />);
      await pick(/עוף/);
      await confirmDraft();
      await userEvent.click(submit());
      await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(1));
      expect(Object.keys(api.openInventoryItem.mock.calls[0][0]).sort()).toEqual(['amount', 'fridgeId', 'openedAtMs', 'operationId', 'productId']);
      expect(await screen.findByText(/"עוף" נפתח\. תוקף עד .*תאריך התווית לא נשמר עם הפריט \(טיוטה בלבד\)\./)).toBeInTheDocument();
      // The draft belonged to that opening: it is cleared for the next item.
      expect(screen.getByRole('button', { name: /תאריך מתווית צוות \(רשות\)/ })).toHaveAttribute('aria-expanded', 'false');
    });

    it('pending (offline) receipt: honest pending text plus the not-saved note', async () => {
      as('staff', true, true);
      api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'pending' });
      render(<OpenItemForm department="kitchen" />);
      await pick(/עוף/);
      await confirmDraft();
      await userEvent.click(submit());
      expect(await screen.findByText(/ממתין לשליחה לשרת\. הוא עדיין לא נשמר בשרת\. תאריך התווית לא נשמר/)).toBeInTheDocument();
    });

    it('a failed opening keeps the draft and the form values for the retry', async () => {
      as('staff', true);
      api.openInventoryItem.mockRejectedValue(Object.assign(new Error('x'), { code: 'unavailable' }));
      render(<OpenItemForm department="kitchen" />);
      await pick(/עוף/);
      await confirmDraft();
      await userEvent.click(submit());
      expect(await screen.findByText(/ניסיון חוזר לא ייצור פריט כפול/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /טיוטה מאושרת/ })).toBeInTheDocument();
      expect(screen.getByText(/לפי התווית: שימוש אחרון/)).toHaveTextContent('26.11.2026');
    });

    it('no opening form without a draft mentions the label date', async () => {
      as('staff', true);
      api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'synced' });
      render(<OpenItemForm department="kitchen" />);
      await pick(/עוף/);
      await userEvent.click(submit());
      expect(await screen.findByText(/"עוף" נפתח/)).not.toHaveTextContent('תאריך התווית');
    });
  });

  describe('V2-1: datePolicy with the C1 flag on', () => {
    // 2026-11-25 12:00 in Jerusalem (UTC+2).
    const NOW = Date.UTC(2026, 10, 25, 10, 0);
    const confirmLabel = async (values: Record<string, string>) => {
      await userEvent.click(screen.getByRole('button', { name: /תאריך מתווית צוות/ }));
      for (const [name, value] of Object.entries(values)) fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
      await userEvent.click(screen.getByRole('button', { name: 'אישור התאריך' }));
    };
    const receiptFor = (lastDay: number, source = 'staff-days') => ({
      operationId: 'x', itemId: 'x', state: 'synced',
      effectiveExpiry: { version: 2, expiryMs: Date.UTC(2026, 10, lastDay, 22), openingDate: { year: 2026, month: 11, day: 25 },
        lastUsableDate: { year: 2026, month: 11, day: lastDay }, limitingSource: source, catalogDays: 2, usageDaysLimit: 2 },
    });
    beforeEach(() => {
      api.datePolicyEnabled = true;
      vi.spyOn(Date, 'now').mockReturnValue(NOW);
    });
    afterEach(() => vi.mocked(Date.now).mockRestore?.());

    it('label dated today: sends {version:2, usageDays} with the captured instant and shows the server-confirmed inclusive day', async () => {
      as('staff', true);
      api.openInventoryItem.mockResolvedValue(receiptFor(26));
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
      expect(screen.getByText(/התוקף הסופי נקבע בשרת/)).toBeInTheDocument();
      await userEvent.click(submit());
      await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(1));
      const input = api.openInventoryItem.mock.calls[0][0];
      expect(input).toEqual({ operationId: expect.any(String), productId: 'p-u', amount: 1, fridgeId: undefined, openedAtMs: NOW, datePolicy: { version: 2, usageDays: 2 } });
      expect(await screen.findByText('"ביצים" נפתח. לשימוש עד סוף 26.11.2026 (נקבע בשרת לפי ימי השימוש בתווית).')).toBeInTheDocument();
      expect(screen.queryByText(/לא נשמר/)).toBeNull();
    });

    it('pending receipt: device calculation, explicitly not server-confirmed', async () => {
      as('staff', true, true);
      api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'pending' });
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
      await userEvent.click(submit());
      const note = await screen.findByText(/נשמר במכשיר וממתין לשליחה לשרת/);
      expect(note).toHaveTextContent('הוא עדיין לא נשמר בשרת');
      expect(note).toHaveTextContent('לפי חישוב המכשיר: לשימוש עד סוף 26.11.2026; התוקף הסופי ייקבע בשרת בעת השליחה.');
      expect(note).not.toHaveTextContent('נקבע בשרת לפי');
    });

    it('catalog shorter than the label: preview shows the cap; the server receipt names the catalog', async () => {
      as('staff', true);
      api.openInventoryItem.mockResolvedValue(receiptFor(26, 'catalog'));
      render(<OpenItemForm department="kitchen" />);
      await pick(/עוף/); // 2-day catalog
      await confirmLabel({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '5' });
      expect(screen.getByText(/הקטלוג מגביל ל־2 ימים: לפי חישוב, לשימוש עד סוף/)).toHaveTextContent('26.11.2026');
      await userEvent.click(submit());
      expect(await screen.findByText(/נקבע בשרת לפי זמן התוקף בקטלוג/)).toBeInTheDocument();
      expect(api.openInventoryItem.mock.calls[0][0].datePolicy).toEqual({ version: 2, usageDays: 5 });
    });

    it('immutable retry: same ID, instant and policy; a changed label is a new submission', async () => {
      as('staff', true);
      api.openInventoryItem.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unavailable' }));
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
      await userEvent.click(submit());
      expect(await screen.findByText(/ניסיון חוזר לא ייצור פריט כפול/)).toBeInTheDocument();
      vi.mocked(Date.now).mockReturnValue(NOW + 60000); // time passes before the retry
      api.openInventoryItem.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unavailable' }));
      await userEvent.click(submit());
      await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(2));
      const [first, second] = api.openInventoryItem.mock.calls.map(c => c[0]);
      expect(second).toEqual(first);
      // Deliberately changing the label creates a new intent.
      await userEvent.click(screen.getByRole('button', { name: 'עריכה' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'ימי שימוש (+N)' }), { target: { value: '3' } });
      await userEvent.click(screen.getByRole('button', { name: 'אישור התאריך' }));
      api.openInventoryItem.mockResolvedValueOnce(receiptFor(27));
      await userEvent.click(submit());
      await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(3));
      const third = api.openInventoryItem.mock.calls[2][0];
      expect(third.operationId).not.toBe(first.operationId);
      expect(third.datePolicy).toEqual({ version: 2, usageDays: 3 });
    });

    it('earlier label date without a time blocks the main submit rather than silently opening without it', async () => {
      as('staff', true);
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '24', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
      expect(screen.getByText('לתאריך פתיחה שכבר עבר נדרשת שעת פתיחה. היא לא נקבעת אוטומטית.')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /תאריך מאושר|טיוטה מאושרת/ })).toBeNull();
      api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'synced' });
      await userEvent.click(submit());
      expect(api.openInventoryItem).not.toHaveBeenCalled();
      expect(screen.getByRole('textbox', { name: 'יום' })).toHaveValue('24');
    });

    it('earlier label date with an explicit time sends that Jerusalem instant as openedAtMs', async () => {
      as('staff', true);
      api.openInventoryItem.mockResolvedValue(receiptFor(25));
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '24', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2', שעה: '18', דקות: '30' });
      await userEvent.click(submit());
      await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(1));
      expect(api.openInventoryItem.mock.calls[0][0].openedAtMs).toBe(Date.UTC(2026, 10, 24, 16, 30)); // 18:30 IST
    });

    it('a future label date is refused', async () => {
      as('staff', true);
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '26', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
      expect(screen.getByText('תאריך הפתיחה אינו יכול להיות בעתיד.')).toBeInTheDocument();
      await userEvent.click(submit());
      expect(api.openInventoryItem).not.toHaveBeenCalled();
    });

    it('an overflowing date remains an inline error even when the catalog cap is shorter', async () => {
      as('staff', true);
      render(<OpenItemForm department="kitchen" />);
      await pick(/עוף/); // Catalog 2 days, label 3 days: both overflow year 9999.
      await confirmLabel({ יום: '31', חודש: '12', שנה: '9999', 'ימי שימוש (+N)': '3' });
      expect(screen.getByText('התאריך המחושב מחוץ לטווח הנתמך.')).toBeInTheDocument();
      await userEvent.click(submit());
      expect(api.openInventoryItem).not.toHaveBeenCalled();
    });

    it.each([
      { יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' },
      { יום: '31', חודש: '2', שנה: '2026', 'ימי שימוש (+N)': '2' },
    ])('unconfirmed or invalid entered date cannot bypass review via direct form submit: %j', async values => {
      as('staff', true);
      api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'synced' });
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await userEvent.click(screen.getByRole('button', { name: /תאריך מתווית צוות/ }));
      for (const [name, value] of Object.entries(values)) fireEvent.change(screen.getByRole('textbox', { name }), { target: { value } });
      fireEvent.submit(submit().closest('form')!);
      expect(api.openInventoryItem).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: 'ביטול הזנת תאריך' }));
      await userEvent.click(submit());
      await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(1));
      expect(api.openInventoryItem.mock.calls[0][0]).not.toHaveProperty('datePolicy');
    });

    it('deliberately changing today to the next day after a failure creates a fresh intent on the first submit', async () => {
      as('staff', true);
      api.openInventoryItem.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unavailable' }));
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
      await userEvent.click(submit());
      await screen.findByText(/ניסיון חוזר לא ייצור פריט כפול/);
      const first = api.openInventoryItem.mock.calls[0][0];
      vi.mocked(Date.now).mockReturnValue(NOW + 86400000);
      await userEvent.click(screen.getByRole('button', { name: 'עריכה' }));
      fireEvent.change(screen.getByRole('textbox', { name: 'יום' }), { target: { value: '26' } });
      await userEvent.click(screen.getByRole('button', { name: 'אישור התאריך' }));
      api.openInventoryItem.mockResolvedValueOnce(receiptFor(27));
      await userEvent.click(submit());
      await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(2));
      const second = api.openInventoryItem.mock.calls[1][0];
      expect(second.operationId).not.toBe(first.operationId);
      expect(second.openedAtMs).toBe(NOW + 86400000);
    });

    it('server rejection of the dated opening is reported without claiming success', async () => {
      as('staff', true);
      api.openInventoryItem.mockRejectedValue(Object.assign(new Error('x'), { code: 'invalid-input' }));
      render(<OpenItemForm department="kitchen" />);
      await pick(/ביצים/);
      await confirmLabel({ יום: '25', חודש: '11', שנה: '2026', 'ימי שימוש (+N)': '2' });
      await userEvent.click(submit());
      expect(await screen.findByText(/השרת דחה את תאריך התווית או את הפתיחה. הפריט לא נשמר/)).toBeInTheDocument();
      expect(screen.queryByText(/נפתח\./)).toBeNull();
    });
  });

  it('rejects fractional units without calling the server', async () => {
    as('staff', true);
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    fireEvent.change(amount(), { target: { value: '1.5' } });
    await userEvent.click(submit());
    expect(await screen.findAllByText(/מספר שלם של יחידות/)).not.toHaveLength(0);
    expect(api.openInventoryItem).not.toHaveBeenCalled();
  });

  it('retrying after a failed send reuses the same operation ID and opening time', async () => {
    as('staff', true);
    api.openInventoryItem
      .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unavailable' }))
      .mockResolvedValueOnce({ operationId: 'x', itemId: 'x', state: 'synced' });
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    await userEvent.click(submit());
    expect(await screen.findByText(/ניסיון חוזר לא ייצור פריט כפול/)).toBeInTheDocument();
    expect(screen.queryByText(/נפתח/)).not.toBeInTheDocument();
    await userEvent.click(submit());
    await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(2));
    const [first, second] = api.openInventoryItem.mock.calls.map(c => c[0]);
    expect(second.operationId).toBe(first.operationId);
    expect(second.openedAtMs).toBe(first.openedAtMs);
  });

  it('a changed amount after a failure is a new intent', async () => {
    as('staff', true);
    api.openInventoryItem.mockRejectedValue(Object.assign(new Error('x'), { code: 'unavailable' }));
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    await userEvent.click(submit());
    await screen.findByText(/ניסיון חוזר/);
    fireEvent.change(amount(), { target: { value: '2' } });
    await userEvent.click(submit());
    await waitFor(() => expect(api.openInventoryItem).toHaveBeenCalledTimes(2));
    const [first, second] = api.openInventoryItem.mock.calls.map(c => c[0]);
    expect(second.operationId).not.toBe(first.operationId);
  });

  it('permission errors are shown and never treated as success', async () => {
    as('staff', true);
    api.openInventoryItem.mockRejectedValue(Object.assign(new Error('x'), { code: 'permission-denied' }));
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    await userEvent.click(submit());
    expect(await screen.findByText('אין לך הרשאה לבצע פעולה זו.')).toBeInTheDocument();
    expect(screen.queryByText(/נפתח|ממתין/)).not.toBeInTheDocument();
  });

  it('off-shift staff cannot open items; managers can', async () => {
    as('staff', false);
    const { unmount } = render(<OpenItemForm department="kitchen" />);
    expect(await screen.findByText('יש להתחיל משמרת כדי לפתוח פריטים.')).toBeInTheDocument();
    expect(submit()).toBeDisabled();
    unmount();
    as('manager', false);
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    expect(submit()).toBeEnabled();
  });

  it('offline: allowed, explained, and a pending receipt is not called saved', async () => {
    as('staff', true, true);
    api.openInventoryItem.mockResolvedValue({ operationId: 'x', itemId: 'x', state: 'pending' });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    render(<OpenItemForm department="kitchen" />);
    expect(await screen.findByText(/הפריט יישמר במכשיר וישלח לשרת/)).toBeInTheDocument();
    await pick(/ביצים/);
    await userEvent.click(submit());
    expect(await screen.findByText(/נשמר במכשיר וממתין לשליחה לשרת. הוא עדיין לא נשמר בשרת/)).toBeInTheDocument();
    expect(screen.queryByText(/נפתח. תוקף/)).not.toBeInTheDocument();
    expect(setItem).not.toHaveBeenCalledWith('pendingOperations', expect.anything());
    setItem.mockRestore();
  });

  it('retains values and retry intent after failure', async () => {
    as('staff', true);
    api.openInventoryItem.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unavailable' }));
    render(<OpenItemForm department="kitchen" />);
    await pick(/עוף/);
    fireEvent.change(amount(), { target: { value: '0.5' } });
    await userEvent.click(submit());
    await screen.findByText(/ניסיון חוזר לא ייצור פריט כפול/);
    expect(amount()).toHaveValue('0.5');
    expect(screen.getByRole('combobox', { name: 'מוצר' })).toHaveTextContent('עוף');
  });

  it('shows an invalid amount once, on the field, and moves focus there', async () => {
    as('staff', true);
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    fireEvent.change(amount(), { target: { value: '1.5' } });
    await userEvent.click(submit());
    expect(screen.getAllByText(/מספר שלם של יחידות/)).toHaveLength(1);
    expect(amount()).toHaveAttribute('aria-invalid', 'true');
    expect(amount()).toHaveFocus();
  });

  it('keeps the submit button and any server error in the action footer', async () => {
    as('staff', true);
    api.openInventoryItem.mockRejectedValue(Object.assign(new Error('x'), { code: 'permission-denied' }));
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    await userEvent.click(submit());
    const footer = screen.getByTestId('open-item-footer');
    expect(within(footer).getByRole('button', { name: 'פתח פריט' })).toBeInTheDocument();
    expect(await within(footer).findByText('אין לך הרשאה לבצע פעולה זו.')).toBeInTheDocument();
  });

  it('ignores repeated submits while sending', async () => {
    as('staff', true);
    let resolve!: (v: unknown) => void;
    api.openInventoryItem.mockReturnValue(new Promise(r => (resolve = r)));
    render(<OpenItemForm department="kitchen" />);
    await pick(/ביצים/);
    await userEvent.click(submit());
    const sending = screen.getByRole('button', { name: 'שולח...' });
    expect(sending).toBeDisabled();
    fireEvent.submit(sending.closest('form')!);
    expect(api.openInventoryItem).toHaveBeenCalledTimes(1);
    resolve({ operationId: 'x', itemId: 'x', state: 'synced' });
    expect(await screen.findByText(/נפתח/)).toBeInTheDocument();
  });
});
