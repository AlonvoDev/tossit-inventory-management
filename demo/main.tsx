import '@fontsource-variable/assistant';
import React from 'react';
import { createRoot } from 'react-dom/client';
import { CssBaseline } from '@mui/material';
import { AppearanceProvider } from '../src/features/appearance/AppearanceProvider';
import { Demo } from '../src/demo/Demo';

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppearanceProvider><CssBaseline /><Demo /></AppearanceProvider>
  </React.StrictMode>,
);
