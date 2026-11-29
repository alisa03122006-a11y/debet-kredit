import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const SERVER = process.env.VITE_SERVER_URL ?? 'http://localhost:3001';

// npm run build:solo (режим solo) — одиночная игра без сервера: относительные пути,
// чтобы папку dist-solo можно было положить на любой статический хостинг.
export default defineConfig(({ mode }) => ({
  base: mode === 'solo' ? './' : '/',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': SERVER,
      '/socket.io': { target: SERVER, ws: true },
    },
  },
  build: {
    outDir: mode === 'solo' ? 'dist-solo' : 'dist',
    sourcemap: false,
  },
}));
