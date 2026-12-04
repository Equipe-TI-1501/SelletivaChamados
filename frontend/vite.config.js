import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Em desenvolvimento o Vite serve o portal em http://localhost:5173 e repassa /api para a API (127.0.0.1:3333).
 * Em homologação/produção o próprio backend serve a pasta dist (SERVE_FRONTEND=true): mesma origem, sem CORS.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': { target: process.env.API_URL || 'http://127.0.0.1:3333', changeOrigin: false },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      '/api': { target: process.env.API_URL || 'http://127.0.0.1:3333', changeOrigin: false },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 800,
  },
});
