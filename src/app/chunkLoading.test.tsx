import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router-dom';

const auth = vi.hoisted(() => ({ role: 'admin', loaded: [] as string[] }));
vi.mock('../context/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'u' }, isAuthenticated: true, loading: false, profileNotFound: false, role: auth.role }),
}));
vi.mock('../pages/AdminPanel', () => { throw new TypeError('Failed to fetch dynamically imported module'); });
vi.mock('../pages/LoginPage', () => ({ default: () => null }));
vi.mock('../components/UnifiedNavigation', () => { throw new TypeError('Failed to fetch dynamically imported module'); });

const Go = ({ to }: { to: string }) => {
  const navigate = useNavigate();
  return <button onClick={() => navigate(to)}>go</button>;
};
const renderRoutes = async (path: string, to = '/dashboard') => {
  const { AppRoutes } = await import('./routes');
  render(<MemoryRouter initialEntries={[path]}><Go to={to} /><AppRoutes /></MemoryRouter>);
};

describe('lazily loaded screens', () => {
  beforeEach(async () => {
    vi.resetModules();
    auth.role = 'admin';
    auth.loaded = [];
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // Registered per test, so each factory runs again and records the import.
    const page = (name: string) => { auth.loaded.push(name); return () => <div>SCREEN:{name}</div>; };
    vi.doMock('../pages/Dashboard', () => ({ default: page('dashboard') }));
    vi.doMock('../pages/AdminUsersPage', () => ({ default: page('adminUsers') }));
    vi.doMock('../pages/AdminFridgesPage', () => ({ default: page('adminFridges') }));
    vi.doMock('../features/reports/ReportsPage', () => ({ ReportsPage: page('reports') }));
    vi.doMock('../features/settings/SettingsPage', () => ({ SettingsPage: page('settings') }));
    // Load the route tree during fixture setup so a cold MUI import cannot consume the interaction timeout.
    await import('./routes');
  }, 30000);

  it('keeps the app mounted and offers a reload when a screen cannot load, and other screens still open', async () => {
    await renderRoutes('/admin');
    expect(await screen.findByRole('button', { name: 'טעינה מחדש' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'go' }));
    expect(await screen.findByText('SCREEN:dashboard')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'טעינה מחדש' })).not.toBeInTheDocument();
  });

  it('loads every permitted screen after sign-in, before it is visited', async () => {
    await renderRoutes('/dashboard');
    await waitFor(() => expect([...auth.loaded].sort()).toEqual(['adminFridges', 'adminUsers', 'dashboard', 'reports', 'settings']));
  });

  it('does not load management screens for staff', async () => {
    auth.role = 'staff';
    await renderRoutes('/dashboard');
    expect(await screen.findByText('SCREEN:dashboard')).toBeInTheDocument();
    expect(auth.loaded).toEqual(['dashboard']);
  });

  it('keeps the current screen when the navigation cannot load', async () => {
    const { default: App } = await import('./App');
    render(<MemoryRouter initialEntries={['/dashboard']}><App /></MemoryRouter>);
    expect(await screen.findByText('SCREEN:dashboard')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'טעינה מחדש' })).toBeInTheDocument();
  });
});
