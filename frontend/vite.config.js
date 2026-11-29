import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      // In local dev, Vite proxies all /api and /uploads requests to the backend.
      // In production (separate Vercel projects), VITE_API_BASE_URL is set so
      // Axios talks directly to the backend Vercel URL — no proxy needed.
      '/api': { target: 'http://localhost:4000', changeOrigin: true },
      '/uploads': { target: 'http://localhost:4000', changeOrigin: true },
    },
  },
  build: {
    // Output to frontend/dist (default) — the backend serves this in self-hosted mode.
    outDir: 'dist',
    sourcemap: false,
  },
});
