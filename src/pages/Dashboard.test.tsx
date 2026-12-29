import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import userEvent from '@testing-library/user-event';

vi.mock('../components/inventory/ChecklistKits', () => ({ default: (p: { department: string }) => <div>KITS:{p.department}</div> }));
const auth = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('../context/AuthContext', () => ({ useAuth: () => auth.current }));
vi.mock('../components/ItemsList', () => ({
  default: (p: { areaFilter?: string; showDiscardedOnly?: boolean }) => (
    <div>ITEMS:{p.showDiscardedOnly ? 'discarded' : p.areaFilter}</div>
  ),
}));
vi.mock('../components/DashboardKPIs', () => ({ default: () => null }));
vi.mock('../components/ShiftButton', () => ({ default: () => null }));
vi.mock('../components/FloatingActionButton', () => ({
  default: (p: { department: string; variant?: string }) => <button>פתיחת פריט:{p.department}:{p.variant ?? 'fab'}</button>,
}));
vi.mock('../services/discardScheduler', () => ({ startDiscardScheduler: vi.fn(), stopDiscardScheduler: vi.fn() }));

import Dashboard from './Dashboard';

const as = (role: string, department: string) => {
  auth.current = {
    role,
    isOffline: false,
    profile: { uid: 'u', fullName: 'דנה', email: 'd@x.co', role, department, businessId: 'b1' },
  };
};
const renderDashboard = () =>
  render(
    <MemoryRouter>
      <Dashboard />
    </MemoryRouter>,
  );

describe('Dashboard', () => {
  beforeEach(() => localStorage.clear());

  it('never clears legacy queued operations or caches on mount', () => {
    localStorage.setItem('pendingOperations', '[{"type":"add"}]');
    localStorage.setItem('cachedItems_bar', '[]');
    as('staff', 'bar');
    renderDashboard();
    expect(localStorage.getItem('pendingOperations')).toBe('[{"type":"add"}]');
    expect(localStorage.getItem('cachedItems_bar')).toBe('[]');
  });

  it('staff see only their own department, with canonical values passed down', () => {
    as('staff', 'מטבח');
    renderDashboard();
    expect(screen.getByRole('tab', { name: /מטבח/ })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /^בר$/ })).not.toBeInTheDocument();
    expect(screen.getByText('ITEMS:kitchen')).toBeInTheDocument();
    expect(screen.getByText('פתיחת פריט:kitchen:responsive')).toBeInTheDocument();
    expect(screen.getByText('מטבח', { selector: '.MuiChip-label' })).toBeInTheDocument();
  });

  it('preserves staff department restrictions and puts the open action before the list', () => {
    as('staff', 'bar');
    renderDashboard();
    expect(screen.queryByRole('tab', { name: /מטבח/ })).not.toBeInTheDocument();
    const open = screen.getByText('פתיחת פריט:bar:responsive');
    const list = screen.getByText('ITEMS:bar');
    expect(open.compareDocumentPosition(list) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText(/פריטים פעילים|נזרק היום/)).not.toBeInTheDocument();
  });

  it('admins see both departments', () => {
    as('admin', 'bar');
    renderDashboard();
    expect(screen.getByRole('tab', { name: /בר/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /מטבח/ })).toBeInTheDocument();
  });

  it('keeps checklist kits one tap away, before the list, and mounted while collapsed', async () => {
    as('staff', 'bar');
    renderDashboard();
    const kits = screen.getByText('KITS:bar');
    const toggle = screen.getByRole('button', { name: 'קיטים' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toContainElement(kits);
    expect(kits.compareDocumentPosition(screen.getByText('ITEMS:bar')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('KITS:bar')).toBe(kits);
  });

  it('keeps the department heading for screen readers', () => {
    as('staff', 'bar');
    renderDashboard();
    expect(screen.getByRole('heading', { level: 2, name: 'מלאי בר' })).toBeInTheDocument();
  });

  it('has no development tools (self-promotion, sample data)', () => {
    as('admin', 'bar');
    renderDashboard();
    expect(screen.queryByText('קבע הרשאות מנהל')).not.toBeInTheDocument();
    expect(screen.queryByText('הוסף מוצרי דוגמה')).not.toBeInTheDocument();
  });
});
