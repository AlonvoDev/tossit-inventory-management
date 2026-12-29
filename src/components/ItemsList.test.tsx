import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, render, screen, waitFor, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const api = vi.hoisted(() => ({
  listener: null as null | ((items: unknown[]) => void),
  onError: null as null | ((e: unknown) => void),
  subscribeBusinessItems: vi.fn(),
  getBusinessFridges: vi.fn(),
  closeInventoryItem: vi.fn(),
}));
vi.mock('../api/firestoreAPI', () => ({
  subscribeBusinessItems: (b: string, l: (items: unknown[]) => void, e: (err: unknown) => void) => {
    api.listener = l;
    api.onError = e;
    return api.subscribeBusinessItems(b);
  },
}));
vi.mock('../api/fridgesAPI', () => ({ getBusinessFridges: api.getBusinessFridges }));
vi.mock('../api/inventoryOperations', () => ({ closeInventoryItem: api.closeInventoryItem }));
vi.mock('../utils/expiryUtils', () => ({
  formatExpiryTime: () => '01/01',
  getExpiryStatus: () => ({ text: 'בתוקף', color: 'green' }),
}));
vi.mock('./LoadingSkeleton', () => ({ default: () => <div>LOADING</div> }));
const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
const offline = vi.hoisted(() => ({ operations: [] as { operationId: string; itemId: string; state: string }[] }));
vi.mock('../offline/OfflineProvider', () => ({
  useOffline: () => ({ operations: offline.operations, pendingCount: 0, failedCount: 0, error: null, retry: vi.fn() }),
}));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth.current }));

import ItemsList from './ItemsList';

const FUTURE = Date.now() + 5 * 24 * 3600 * 1000;
const ts = (ms: number) => ({ toMillis: () => ms, toDate: () => new Date(ms) });
const mk = (id: string, name: string, area: string, extra: Record<string, unknown> = {}) => ({
  id, productName: name, area, type: 'kg', amount: 0.5, openingTime: ts(Date.now()), expiryTime: ts(FUTURE),
  userId: 'u', businessId: 'b1', discarded: false, isThrown: false, finished: false, ...extra,
});

const as = (role: string, isOnShift = true) => {
  auth.current = {
    businessId: 'b1', role, isOnShift, loading: false,
    profile: { uid: 'u', fullName: 'x', email: 'x@y.co', role, department: 'bar', businessId: 'b1' },
  };
};

const push = (items: unknown[]) => act(() => api.listener!(items));

describe('ItemsList', () => {
  beforeEach(() => {
    offline.operations = [];
    api.subscribeBusinessItems.mockReset().mockReturnValue(() => undefined);
    api.getBusinessFridges.mockReset().mockResolvedValue([]);
    api.closeInventoryItem.mockReset();
    vi.spyOn(crypto, 'randomUUID')
      .mockReturnValueOnce('aaaaaaaa-0000-0000-0000-000000000001')
      .mockReturnValueOnce('aaaaaaaa-0000-0000-0000-000000000002');
  });

  it('shows canonical-area items in the matching tab and updates live', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar'), mk('2', 'עוף', 'kitchen')]);
    expect(await screen.findByText('לימון')).toBeInTheDocument();
    expect(screen.queryByText('עוף')).not.toBeInTheDocument();
    push([mk('1', 'לימון', 'bar'), mk('3', 'נענע', 'בר')]);
    expect(await screen.findByText('נענע')).toBeInTheDocument();
  });

  it('discards with amount and reason via closeInventoryItem and reports success only after the receipt', async () => {
    as('staff');
    let resolve!: (v: unknown) => void;
    api.closeInventoryItem.mockReturnValue(new Promise(r => (resolve = r)));
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    await userEvent.click(await screen.findByRole('button', { name: /נגמר \/ נזרק/ }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByLabelText(/נזרק/));
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'כמות שנזרקה' }), { target: { value: '0.3' } });
    await userEvent.click(within(dialog).getByLabelText('נפגם'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנזרק' }));
    expect(api.closeInventoryItem).toHaveBeenCalledWith({
      operationId: 'aaaaaaaa-0000-0000-0000-000000000001', itemId: '1', action: 'discarded', discardedAmount: 0.3, reason: 'damaged',
    });
    expect(screen.queryByText(/סומן כנזרק/)).not.toBeInTheDocument();
    resolve({ operationId: 'x', itemId: '1', state: 'synced' });
    expect(await screen.findByText('"לימון" סומן כנזרק')).toBeInTheDocument();
  });

  it('rejects a discarded amount larger than the batch', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    await userEvent.click(await screen.findByRole('button', { name: /נגמר \/ נזרק/ }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByLabelText(/נזרק/));
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'כמות שנזרקה' }), { target: { value: '0.6' } });
    await userEvent.click(within(dialog).getByLabelText('פג תוקף'));
    await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנזרק' }));
    expect(within(dialog).getByText('הכמות לא יכולה לעלות על 0.5')).toBeInTheDocument();
    expect(api.closeInventoryItem).not.toHaveBeenCalled();
  });

  it('retry after a failed send reuses the operation ID', async () => {
    as('staff');
    api.closeInventoryItem
      .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unavailable' }))
      .mockResolvedValueOnce({ operationId: 'x', itemId: '1', state: 'synced' });
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    await userEvent.click(await screen.findByRole('button', { name: /נגמר \/ נזרק/ }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנגמר' }));
    expect(await within(dialog).findByText(/ניסיון חוזר לא יבצע את הפעולה פעמיים/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנגמר' }));
    await waitFor(() => expect(api.closeInventoryItem).toHaveBeenCalledTimes(2));
    expect(api.closeInventoryItem.mock.calls[1][0].operationId).toBe(api.closeInventoryItem.mock.calls[0][0].operationId);
    expect(await screen.findByText('"לימון" סומן כנגמר')).toBeInTheDocument();
  });

  it('a concurrent close by someone else is explained, not reported as success', async () => {
    as('staff');
    api.closeInventoryItem.mockRejectedValue(Object.assign(new Error('x'), { code: 'already-closed' }));
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    await userEvent.click(await screen.findByRole('button', { name: /נגמר \/ נזרק/ }));
    const dialog = screen.getByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנגמר' }));
    expect(await within(dialog).findByText(/כבר סומן כנגמר או כנזרק על ידי פעולה אחרת/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'סמן כנגמר' })).not.toBeInTheDocument();
    expect(screen.queryByText(/"לימון" סומן/)).not.toBeInTheDocument();
  });

  it('badges items with pending or failed queued operations', async () => {
    as('staff');
    offline.operations = [
      { operationId: 'o1', itemId: '1', state: 'pending' },
      { operationId: 'o2', itemId: '2', state: 'failed' },
      { operationId: 'o3', itemId: '3', state: 'synced' },
    ];
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar'), mk('2', 'נענע', 'bar'), mk('3', 'ליים', 'bar')]);
    expect(await screen.findByText('ממתין לשליחה')).toBeInTheDocument();
    expect(screen.getByText('הפעולה נכשלה')).toBeInTheDocument();
    expect(screen.getAllByText(/ממתין לשליחה|הפעולה נכשלה/)).toHaveLength(2);
  });

  it('closing offline is allowed and a pending receipt is reported as not yet saved', async () => {
    as('staff');
    api.closeInventoryItem.mockResolvedValue({ operationId: 'x', itemId: '1', state: 'pending' });
    render(<ItemsList areaFilter="bar" isOffline />);
    push([mk('1', 'לימון', 'bar')]);
    await userEvent.click(await screen.findByRole('button', { name: /נגמר \/ נזרק/ }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'סמן כנגמר' }));
    expect(await screen.findByText('העדכון של "לימון" ממתין לשליחה לשרת ועדיין לא נשמר')).toBeInTheDocument();
  });

  it('keeps expiry and failed-sync labels visible together', async () => {
    as('staff');
    offline.operations = [{ operationId: 'o1', itemId: '1', state: 'failed' }];
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'שמנת', 'bar', { expiryTime: ts(Date.now() - 3600e3) })]);
    const card = (await screen.findByText('שמנת')).closest('article') as HTMLElement;
    expect(within(card).getByText('פג תוקף')).toBeInTheDocument();
    expect(within(card).getByText('הפעולה נכשלה')).toBeInTheDocument();
    expect(within(card).getByText('0.5 ק״ג')).toBeInTheDocument();
  });

  it('distinguishes empty scope from no search matches', async () => {
    as('staff');
    const { unmount } = render(<ItemsList areaFilter="bar" />);
    push([]);
    expect(await screen.findByText('אין פריטים פתוחים כרגע')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'נקה חיפוש וסינון' })).not.toBeInTheDocument();
    unmount();
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    await screen.findByText('לימון');
    fireEvent.change(screen.getByRole('textbox', { name: 'חיפוש פריט' }), { target: { value: 'אין כזה' } });
    expect(await screen.findByText('אין פריטים שתואמים לחיפוש או לסינון')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'נקה חיפוש וסינון' }));
    expect(await screen.findByText('לימון')).toBeInTheDocument();
  });

  it('keeps permission errors visible instead of an empty list', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    act(() => api.onError!(Object.assign(new Error('x'), { code: 'permission-denied' })));
    expect(await screen.findByRole('alert')).toHaveTextContent('אין לך הרשאה לבצע פעולה זו.');
    expect(screen.queryByText('אין פריטים פתוחים כרגע')).not.toBeInTheDocument();
  });

  it('filters by status with counts that match the list', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'שמנת', 'bar', { expiryTime: ts(Date.now() - 3600e3) }), mk('2', 'נענע', 'bar', { expiryTime: ts(Date.now() + 5 * 3600e3) }), mk('3', 'לימון', 'bar')]);
    await screen.findByText('לימון');
    await userEvent.click(screen.getByRole('button', { name: 'פג תוקף (1)' }));
    expect(screen.getByText('שמנת')).toBeInTheDocument();
    expect(screen.queryByText('לימון')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'הכל (3)' }));
    expect(screen.getByText('לימון')).toBeInTheDocument();
  });

  it('V1: groups open items by urgency (expired → expiring → valid) with text headers and counts', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    push([
      mk('3', 'לימון', 'bar'),
      mk('1', 'שמנת', 'bar', { expiryTime: ts(Date.now() - 3600e3) }),
      mk('2', 'נענע', 'bar', { expiryTime: ts(Date.now() + 5 * 3600e3) }),
      mk('4', 'קצפת', 'bar', { expiryTime: ts(Date.now() + 6 * 3600e3) }),
    ]);
    await screen.findByText('לימון');
    const groups = screen.getAllByRole('group').filter(g => g.getAttribute('aria-labelledby')?.startsWith('group-'));
    expect(groups.map(g => g.querySelector('[id^="group-"]')!.textContent)).toEqual(['פג תוקף1', 'עומד לפוג2', 'בתוקף1']);
    expect(within(groups[1]).getAllByRole('heading').map(h => h.textContent)).toEqual(['נענע', 'קצפת']);
    // Each row still states its status in text, not colour alone.
    expect(within(screen.getByRole('article', { name: 'שמנת, פג תוקף' })).getByText('פג תוקף')).toBeInTheDocument();
  });

  it('V1: a single status filter shows one plain list without group headers', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'שמנת', 'bar', { expiryTime: ts(Date.now() - 3600e3) }), mk('3', 'לימון', 'bar')]);
    await userEvent.click(await screen.findByRole('button', { name: 'פג תוקף (1)' }));
    expect(document.querySelector('[id^="group-"]')).toBeNull();
    expect(screen.getByRole('article', { name: 'שמנת, פג תוקף' })).toBeInTheDocument();
  });

  describe('V1-R1: table layout is chosen from the list width, not the viewport', () => {
    const observe = (width: number) => {
      vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(width);
      vi.stubGlobal('ResizeObserver', class { constructor(private cb: () => void) {} observe() { this.cb(); } disconnect() {} });
    };
    afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

    it.each([[899, 'stacked'], [959, 'stacked'], [960, 'table'], [1280, 'table']] as const)('%ipx list → %s rows', async (width, layout) => {
      observe(width);
      as('staff');
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'רוטב פסיפלורה ביתי עם וניל ומעט צ׳ילי לקוקטיילים של הערב', 'bar')]);
      const row = (await screen.findByRole('article', { name: /רוטב פסיפלורה/ })) as HTMLElement;
      expect(row).toHaveAttribute('data-layout', layout);
      expect(!!screen.queryByTestId('inventory-column-header')).toBe(layout === 'table');
      expect(within(row).getByRole('button', { name: /נגמר \/ נזרק/ })).toBeInTheDocument();
    });

    it('without ResizeObserver the list stays stacked (fits any width)', async () => {
      vi.stubGlobal('ResizeObserver', undefined);
      as('staff');
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'לימון', 'bar')]);
      expect(await screen.findByRole('article', { name: /לימון/ })).toHaveAttribute('data-layout', 'stacked');
    });
  });

  it('V2-1: calendar-policy items show the inclusive last usable day, not the exclusive midnight boundary', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    const boundary = Date.UTC(2026, 10, 26, 22); // 27.11 00:00 Jerusalem = exclusive end of 26.11
    push([mk('v2', 'לימון v2', 'bar', { expiryTime: ts(boundary), expiryPolicyVersion: 2, lastUsableDate: { year: 2026, month: 11, day: 26 } })]);
    const row = await screen.findByRole('article', { name: /לימון v2/ });
    expect(row).toHaveTextContent('סוף 26.11');
    expect(row).not.toHaveTextContent('27.11, 00:00');
  });

  it('R1: a status filter chosen in inventory does not hide discarded items after switching mode', async () => {
    as('admin');
    const { rerender } = render(<ItemsList areaFilter="bar" />);
    const records = [
      mk('review-open', 'פתוח לבדיקה', 'bar', { expiryTime: ts(Date.now() - 3600e3) }),
      mk('review-discarded', 'נזרק לבדיקה', 'bar', { discarded: true, isThrown: true }),
    ];
    push(records);
    await userEvent.click(await screen.findByRole('button', { name: 'פג תוקף (1)' }));
    rerender(<ItemsList showDiscardedOnly />);
    push(records);
    expect(await screen.findByText('נזרק לבדיקה')).toBeInTheDocument();
    expect(screen.queryByText('אין פריטים שתואמים לחיפוש או לסינון')).not.toBeInTheDocument();
    // Back to inventory: no stale hidden filter; all open items shown and "הכל" selected.
    rerender(<ItemsList areaFilter="bar" />);
    push(records);
    expect(await screen.findByText('פתוח לבדיקה')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'הכל (1)' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('R1: a genuinely empty discarded scope says so, without a false active-filter message', async () => {
    as('admin');
    const { rerender } = render(<ItemsList areaFilter="bar" />);
    push([mk('o', 'פתוח', 'bar', { expiryTime: ts(Date.now() - 3600e3) })]);
    await userEvent.click(await screen.findByRole('button', { name: 'פג תוקף (1)' }));
    rerender(<ItemsList showDiscardedOnly />);
    push([mk('o', 'פתוח', 'bar', { expiryTime: ts(Date.now() - 3600e3) })]);
    expect(await screen.findByText('אין פריטים שנזרקו')).toBeInTheDocument();
    expect(screen.queryByText('אין פריטים שתואמים לחיפוש או לסינון')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'נקה חיפוש וסינון' })).not.toBeInTheDocument();
  });

  it('R3: combined admin scope labels the department of same-name items', async () => {
    as('admin');
    render(<ItemsList showDiscardedOnly />);
    push([
      mk('b', 'לימון', 'bar', { discarded: true, isThrown: true }),
      mk('k', 'לימון', 'kitchen', { discarded: true, isThrown: true }),
    ]);
    const cards = await screen.findAllByRole('article', { name: /לימון/ });
    expect(cards).toHaveLength(2);
    expect(cards.map(c => within(c).getByTestId('department').textContent).sort()).toEqual(['בר', 'מטבח']);
  });

  it('R3: a single-department tab does not repeat the department on every card', async () => {
    as('admin');
    render(<ItemsList areaFilter="bar" />);
    push([mk('b', 'לימון', 'bar')]);
    const card = await screen.findByRole('article', { name: /לימון/ });
    expect(within(card).queryByTestId('department')).not.toBeInTheDocument();
  });

  it('R2: search, fridge and status controls have at least 44px targets', async () => {
    as('staff');
    api.getBusinessFridges.mockResolvedValue([{ id: 'f1', name: 'מקרר', department: 'bar', businessId: 'b1' }]);
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    const chip = await screen.findByRole('button', { name: 'הכל (1)' });
    expect(getComputedStyle(chip).minHeight).toBe('44px');
    const search = screen.getByRole('textbox', { name: 'חיפוש פריט' }).closest('.MuiInputBase-root') as HTMLElement;
    expect(getComputedStyle(search).minHeight).toBe('44px');
    const fridge = (await screen.findByRole('combobox', { name: 'מקרר' })).closest('.MuiInputBase-root') as HTMLElement;
    expect(getComputedStyle(fridge).minHeight).toBe('44px');
  });

  it('restores focus to the item action button when the dialog is dismissed', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    const opener = await screen.findByRole('button', { name: /נגמר \/ נזרק — לימון/ });
    await userEvent.click(opener);
    await screen.findByRole('dialog');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();
  });

  it('prevents a repeated close while the first request is pending', async () => {
    as('staff');
    let resolve!: (v: unknown) => void;
    api.closeInventoryItem.mockReturnValue(new Promise(r => (resolve = r)));
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    await userEvent.click(await screen.findByRole('button', { name: /נגמר \/ נזרק — לימון/ }));
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'סמן כנגמר' });
    await userEvent.click(confirm);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /שולח/ }));
    expect(api.closeInventoryItem).toHaveBeenCalledTimes(1);
    resolve({ operationId: 'x', itemId: '1', state: 'synced' });
    expect(await screen.findByText('"לימון" סומן כנגמר')).toBeInTheDocument();
  });

  it('off-shift staff cannot open the action dialog', async () => {
    as('staff', false);
    render(<ItemsList areaFilter="bar" />);
    push([mk('1', 'לימון', 'bar')]);
    expect(await screen.findByRole('button', { name: /נגמר \/ נזרק/ })).toBeDisabled();
    expect(screen.getByText(/יש להתחיל משמרת/)).toBeInTheDocument();
  });

  it('shows load errors in Hebrew', async () => {
    as('staff');
    render(<ItemsList areaFilter="bar" />);
    act(() => api.onError!(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })));
    expect(await screen.findByText('אין לך הרשאה לבצע פעולה זו.')).toBeInTheDocument();
  });

  const EXPIRED = { expiryTime: ts(Date.now() - 3600e3) };
  const openDialog = async (name: string) => {
    await userEvent.click(await screen.findByRole('button', { name: `נגמר / נזרק — ${name}` }));
    return screen.getByRole('dialog');
  };

  describe('expired items are closed only by an explicit choice', () => {
    it('stores a discard with the expired reason after choosing it', async () => {
      as('staff');
      api.closeInventoryItem.mockResolvedValue({ operationId: 'x', itemId: '1', state: 'synced' });
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'שמנת', 'bar', EXPIRED)]);
      const dialog = await openDialog('שמנת');
      expect(within(dialog).getByRole('button', { name: 'בחר נגמר או נזרק' })).toBeDisabled();
      await userEvent.click(within(dialog).getByRole('radio', { name: /^נזרק/ }));
      await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנזרק' }));
      expect(api.closeInventoryItem).toHaveBeenCalledWith({
        operationId: expect.any(String), itemId: '1', action: 'discarded', discardedAmount: 0.5, reason: 'expired',
      });
    });

    it('refuses the preselected action at submit if the item expired since the last clock tick', async () => {
      as('staff');
      api.closeInventoryItem.mockResolvedValue({ operationId: 'x', itemId: '1', state: 'synced' });
      const start = Date.now();
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'שמנת', 'bar', { expiryTime: ts(start + 20_000) })]);
      const dialog = await openDialog('שמנת');
      const clock = vi.spyOn(Date, 'now').mockReturnValue(start + 21_000);
      try {
        await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנגמר' }));
        expect(api.closeInventoryItem).not.toHaveBeenCalled();
        expect(within(dialog).getByRole('button', { name: 'בחר נגמר או נזרק' })).toBeDisabled();
        await userEvent.click(within(dialog).getByRole('radio', { name: /^נגמר/ }));
        await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנגמר' }));
        expect(api.closeInventoryItem).toHaveBeenCalledWith({ operationId: expect.any(String), itemId: '1', action: 'finished' });
      } finally { clock.mockRestore(); }
    });

    it('retries with the edited reason under the same operation ID', async () => {
      as('staff');
      api.closeInventoryItem
        .mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'unavailable' }))
        .mockResolvedValueOnce({ operationId: 'x', itemId: '1', state: 'synced' });
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'שמנת', 'bar', EXPIRED)]);
      const dialog = await openDialog('שמנת');
      await userEvent.click(within(dialog).getByRole('radio', { name: /^נזרק/ }));
      await userEvent.click(within(dialog).getByRole('radio', { name: 'אחר' }));
      await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנזרק' }));
      await within(dialog).findByText(/ניסיון חוזר לא יבצע/);
      expect(within(dialog).getByRole('radio', { name: 'אחר' })).toBeChecked();
      await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנזרק' }));
      await waitFor(() => expect(api.closeInventoryItem).toHaveBeenCalledTimes(2));
      expect(api.closeInventoryItem.mock.calls[1][0]).toEqual(api.closeInventoryItem.mock.calls[0][0]);
      expect(api.closeInventoryItem.mock.calls[1][0].reason).toBe('other');
    });

    it('starts the next item with an empty draft', async () => {
      as('staff');
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'שמנת', 'bar', EXPIRED), mk('2', 'נענע', 'bar', EXPIRED)]);
      const first = await openDialog('שמנת');
      await userEvent.click(within(first).getByRole('radio', { name: /^נזרק/ }));
      await userEvent.click(within(first).getByRole('radio', { name: 'נפגם' }));
      await userEvent.click(within(first).getByRole('button', { name: 'ביטול' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const second = await openDialog('נענע');
      for (const radio of within(second).getAllByRole('radio')) expect(radio).not.toBeChecked();
      await userEvent.click(within(second).getByRole('radio', { name: /^נזרק/ }));
      expect(within(second).getByRole('radio', { name: 'פג תוקף' })).toBeChecked();
    });
  });

  describe('result notice and keyboard focus', () => {
    const close = async (name: string) => {
      const dialog = await openDialog(name);
      await userEvent.click(within(dialog).getByRole('button', { name: 'סמן כנגמר' }));
    };

    it('shows the result in a fixed notice', async () => {
      as('staff');
      api.closeInventoryItem.mockResolvedValue({ operationId: 'x', itemId: '1', state: 'synced' });
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'לימון', 'bar')]);
      await close('לימון');
      const alert = (await screen.findByText('"לימון" סומן כנגמר')).closest('[role="status"]') as HTMLElement;
      expect(alert).toHaveClass('MuiAlert-colorSuccess');
      expect(getComputedStyle(alert.closest('.MuiSnackbar-root')!).position).toBe('fixed');
    });

    it.each([['synced', 'MuiAlert-colorSuccess', '"לימון" סומן כנגמר'], ['failed', 'MuiAlert-colorError', 'העדכון של "לימון" נכשל ולא נשמר בשרת']])(
      'a pending result is not shown as success, then follows its operation to %s', async (state, colour, text) => {
        as('staff');
        api.closeInventoryItem.mockResolvedValue({ operationId: 'op', itemId: '1', state: 'pending' });
        offline.operations = [{ operationId: 'op', itemId: '1', state: 'pending' }];
        const { rerender } = render(<ItemsList areaFilter="bar" isOffline />);
        push([mk('1', 'לימון', 'bar')]);
        await close('לימון');
        const pending = await screen.findByText('העדכון של "לימון" ממתין לשליחה לשרת ועדיין לא נשמר');
        expect(pending.closest('[role="status"]')).toHaveClass('MuiAlert-colorInfo');
        offline.operations = [{ operationId: 'op', itemId: '1', state }];
        rerender(<ItemsList areaFilter="bar" />);
        expect(screen.getByText(text).closest('[role="status"]')).toHaveClass(colour);
      });

    it.each([['לימון', 'נענע'], ['ליים', 'נענע']])('after closing %s focus moves to the nearest row, %s', async (closed, next) => {
      as('staff');
      const items = [mk('1', 'לימון', 'bar'), mk('2', 'נענע', 'bar', { expiryTime: ts(FUTURE + 1) }), mk('3', 'ליים', 'bar', { expiryTime: ts(FUTURE + 2) })];
      api.closeInventoryItem.mockResolvedValue({ operationId: 'x', itemId: '1', state: 'synced' });
      render(<ItemsList areaFilter="bar" />);
      push(items);
      await close(closed);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      push(items.map(item => (item.productName === closed ? { ...item, finished: true } : item)));
      await waitFor(() => expect(screen.getByRole('button', { name: `נגמר / נזרק — ${next}` })).toHaveFocus());
    });

    it('after closing the last item focus moves to the empty-list message', async () => {
      as('staff');
      api.closeInventoryItem.mockResolvedValue({ operationId: 'x', itemId: '1', state: 'synced' });
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'לימון', 'bar')]);
      await close('לימון');
      push([mk('1', 'לימון', 'bar', { finished: true })]);
      await waitFor(() => expect(screen.getByText('אין פריטים פתוחים כרגע')).toHaveFocus());
    });

    it('never takes focus from a control the user has moved to', async () => {
      as('staff');
      api.closeInventoryItem.mockResolvedValue({ operationId: 'x', itemId: '1', state: 'synced' });
      render(<ItemsList areaFilter="bar" />);
      push([mk('1', 'לימון', 'bar'), mk('2', 'נענע', 'bar')]);
      await close('לימון');
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      const search = screen.getByRole('textbox', { name: 'חיפוש פריט' });
      act(() => search.focus());
      push([mk('1', 'לימון', 'bar', { finished: true }), mk('2', 'נענע', 'bar')]);
      await waitFor(() => expect(screen.queryByText('לימון')).not.toBeInTheDocument());
      expect(search).toHaveFocus();
    });
  });

  describe('scoped exceptions', () => {
    const mixed = [mk('1', 'שמנת', 'bar', EXPIRED), mk('2', 'נענע', 'bar'), mk('3', 'חומוס', 'kitchen', { expiryTime: ts(Date.now() - 5 * 3600e3) })];

    it('"active" never offers an expired count, while the open list keeps a genuine zero', async () => {
      as('admin');
      const { unmount } = render(<ItemsList showActiveOnly />);
      push(mixed);
      expect(await screen.findByRole('button', { name: 'הכל (1)' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /^פג תוקף/ })).not.toBeInTheDocument();
      unmount();
      render(<ItemsList areaFilter="bar" />);
      push([mk('2', 'נענע', 'bar')]);
      expect(await screen.findByRole('button', { name: 'פג תוקף (0)' })).toBeInTheDocument();
      expect(screen.getByTestId('exceptions-summary')).toHaveTextContent('כל המחלקות: אין פריטים שפג תוקפם וממתינים לטיפול');
    });

    it('an admin sees both departments counted, whatever the tab, search or filter', async () => {
      as('admin');
      render(<ItemsList areaFilter="bar" />);
      push(mixed);
      const text = 'כל המחלקות: 2 פריטים ממתינים לטיפול (בר 1 · מטבח 1) · הוותיק פג לפני 5 שעות';
      expect(await screen.findByTestId('exceptions-summary')).toHaveTextContent(text);
      await userEvent.click(screen.getByRole('button', { name: /^בתוקף/ }));
      fireEvent.change(screen.getByRole('textbox', { name: 'חיפוש פריט' }), { target: { value: 'אין כזה' } });
      await screen.findByText('אין פריטים שתואמים לחיפוש או לסינון');
      expect(screen.getByTestId('exceptions-summary')).toHaveTextContent(text);
    });

    it('a manager sees their own department only, staff see no summary, and errors show no count', async () => {
      as('manager');
      const { unmount } = render(<ItemsList areaFilter="bar" />);
      push([mixed[0], mixed[1]]);
      expect(await screen.findByTestId('exceptions-summary')).toHaveTextContent('מחלקת בר: פריט אחד ממתין לטיפול · הוותיק פג לפני שעה');
      act(() => api.onError!(Object.assign(new Error('x'), { code: 'permission-denied' })));
      expect(screen.queryByTestId('exceptions-summary')).not.toBeInTheDocument();
      unmount();
      as('staff');
      render(<ItemsList areaFilter="bar" />);
      push([mixed[0]]);
      await screen.findByText('שמנת');
      expect(screen.queryByTestId('exceptions-summary')).not.toBeInTheDocument();
    });
  });
});
