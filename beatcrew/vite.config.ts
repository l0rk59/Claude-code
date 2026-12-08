import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' : the same build is loaded from file:// (Electron) and from
// https://localhost (Capacitor on Android).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 2000,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
