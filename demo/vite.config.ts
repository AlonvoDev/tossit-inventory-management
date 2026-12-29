import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// No PWA plugin or Firebase bootstrapping in the standalone portfolio build.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist', emptyOutDir: true },
});
