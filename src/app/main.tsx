import '@fontsource-variable/assistant';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CssBaseline } from '@mui/material';
import { BrowserRouter } from 'react-router-dom';
import { AppearanceProvider } from '../features/appearance/AppearanceProvider';
import { AuthProvider } from '../context/AuthContext';
import { NotificationProvider } from '../context/NotificationContext';
import { ShiftProvider } from '../context/ShiftContext';
import { OfflineProvider } from '../offline/OfflineProvider';
import App from './App';
import { PWAPrompt } from '../pwa/PWAPrompt';
import { OfflineIndicator } from '../pwa/OfflineIndicator';
import { registerSW } from 'virtual:pwa-register';
import { setUpdateAvailable } from '../pwa/updateStore';
import '../index.css';

// Initialize the app
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      {/* V1: light/dark/system appearance; owns the MUI ThemeProvider. */}
      <AppearanceProvider>
        <CssBaseline />
        <AuthProvider>
          {/* Codex C3: durable inventory queue + replay lifecycle; mounted once, inside AuthProvider. */}
          <OfflineProvider>
            <NotificationProvider>
              <ShiftProvider>
                <App />
                <PWAPrompt />
                <OfflineIndicator />
              </ShiftProvider>
            </NotificationProvider>
          </OfflineProvider>
        </AuthProvider>
      </AppearanceProvider>
    </BrowserRouter>
  </StrictMode>,
);

// The single service-worker registration (src/pwa/service-worker.ts, root scope).
// A waiting update is kept until the user accepts it in PWAPrompt; it never activates on its own.
if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onNeedRefresh() {
      setUpdateAvailable(async () => {
        const sw = navigator.serviceWorker;
        const registration = await sw.getRegistration();
        const waiting = registration?.waiting;
        if (!waiting) {
          // Another tab may already have activated the update.
          if (registration?.active && !registration.installing) return window.location.reload();
          throw new Error('No waiting worker');
        }
        const worker = waiting;
        await new Promise<void>((resolve, reject) => {
          function cleanup() {
            window.clearTimeout(timer);
            sw.removeEventListener('controllerchange', check);
            worker.removeEventListener('statechange', check);
          }
          function check() {
            if (sw.controller !== worker && worker.state !== 'activated') return;
            cleanup();
            resolve();
          }
          const timer = window.setTimeout(() => {
            cleanup();
            reject(new Error('Service worker activation timed out'));
          }, 12000);
          sw.addEventListener('controllerchange', check);
          worker.addEventListener('statechange', check);
          try {
            worker.postMessage({ type: 'SKIP_WAITING' });
            check();
          } catch (error) {
            cleanup();
            reject(error);
          }
        });
        window.location.reload();
      });
    },
    onRegisterError(error: unknown) {
      console.error('Service worker registration failed:', error);
    },
  });
}
