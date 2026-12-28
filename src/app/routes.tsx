import React, { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Box, CircularProgress, Typography } from '@mui/material';
import LoginPage from '../pages/LoginPage';
import RegisterPage from '../pages/RegisterPage';
import NotFound from '../pages/NotFound';
import NotAuthorized from '../pages/NotAuthorized';
import { useAuth } from '../context/AuthContext';
import { AppRouteId, canAccessRoute } from './access';
import { ChunkBoundary } from './ChunkBoundary';

const load = {
  dashboard: () => import('../pages/Dashboard'),
  admin: () => import('../pages/AdminPanel'),
  adminUsers: () => import('../pages/AdminUsersPage'),
  adminFridges: () => import('../pages/AdminFridgesPage'),
  reports: () => import('../features/reports/ReportsPage').then(m => ({ default: m.ReportsPage })),
  settings: () => import('../features/settings/SettingsPage').then(m => ({ default: m.SettingsPage })),
} satisfies Record<AppRouteId, () => Promise<{ default: React.ComponentType }>>;
const Dashboard = React.lazy(load.dashboard);
const AdminPanel = React.lazy(load.admin);
const AdminUsersPage = React.lazy(load.adminUsers);
const AdminFridgesPage = React.lazy(load.adminFridges);
const ReportsPage = React.lazy(load.reports);
const SettingsPage = React.lazy(load.settings);

export const AuthLoadingScreen: React.FC = () => (
  <Box
    role="status"
    aria-live="polite"
    sx={{
      minHeight: '60vh',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 2,
    }}
  >
    <CircularProgress />
    <Typography color="text.secondary">טוען את פרטי המשתמש...</Typography>
  </Box>
);

/**
 * Gate for every signed-in screen. Order matters:
 * signed out -> login; signed in without an active profile -> access screen;
 * profile without the role for this screen -> not authorized.
 */
const RequireAccess: React.FC<{ route: AppRouteId; children: React.ReactElement }> = ({
  route,
  children,
}) => {
  const { user, isAuthenticated, profileNotFound, role } = useAuth();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (!isAuthenticated) {
    return <NotAuthorized reason={profileNotFound ? 'no-profile' : 'profile-error'} />;
  }
  if (!canAccessRoute(role, route)) {
    return <NotAuthorized reason="role" />;
  }
  return children;
};

const safeReturnPath = (state: unknown): string => {
  const from = (state as { from?: unknown } | null)?.from;
  // Only same-app absolute paths; never protocol-relative or external URLs.
  return typeof from === 'string' && from.startsWith('/') && !from.startsWith('//') && from !== '/login'
    ? from
    : '/dashboard';
};

const PublicOnly: React.FC<{ children: React.ReactElement }> = ({ children }) => {
  const { user } = useAuth();
  const location = useLocation();
  // A signed-in account without access is sent to a protected path, which shows the access screen.
  return user ? <Navigate to={safeReturnPath(location.state)} replace /> : children;
};

export const AppRoutes = () => {
  const { loading, isAuthenticated, role } = useAuth();
  const { pathname } = useLocation();

  // Once signed in, keep every screen this role can open in memory. A later network drop or deploy
  // must not make an unvisited screen unavailable. The first render of a screen reports a failure.
  useEffect(() => {
    if (!isAuthenticated) return;
    for (const id of Object.keys(load) as AppRouteId[]) {
      if (canAccessRoute(role, id)) void load[id]().catch(() => undefined);
    }
  }, [isAuthenticated, role]);

  // Render nothing role-specific until identity and profile are resolved.
  if (loading) {
    return <AuthLoadingScreen />;
  }

  return (
    <ChunkBoundary resetKey={pathname}>
      <React.Suspense fallback={<Typography role="status">טוען מסך…</Typography>}>
        <Routes>
          {/* Public routes */}
          <Route path="/login" element={<PublicOnly><LoginPage /></PublicOnly>} />
          <Route path="/register" element={<PublicOnly><RegisterPage /></PublicOnly>} />

          {/* Protected routes */}
          <Route path="/dashboard" element={<RequireAccess route="dashboard"><Dashboard /></RequireAccess>} />
          <Route path="/reports" element={<RequireAccess route="reports"><ReportsPage /></RequireAccess>} />
          <Route path="/settings" element={<RequireAccess route="settings"><SettingsPage /></RequireAccess>} />
          <Route path="/admin" element={<RequireAccess route="admin"><AdminPanel /></RequireAccess>} />
          <Route path="/admin/users" element={<RequireAccess route="adminUsers"><AdminUsersPage /></RequireAccess>} />
          <Route path="/admin/fridges" element={<RequireAccess route="adminFridges"><AdminFridgesPage /></RequireAccess>} />
          <Route path="/not-authorized" element={<NotAuthorized reason="role" />} />

          {/* Default routes */}
          <Route path="/" element={<Navigate to="/dashboard" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </React.Suspense>
    </ChunkBoundary>
  );
};
