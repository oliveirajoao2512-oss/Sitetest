import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: 'web',
  plugins: [react(), tailwindcss()],
  // Nada embutido como data: — mantém a política de segurança (CSP) rígida.
  build: { outDir: 'dist', emptyOutDir: true, assetsInlineLimit: 0 },
  // `npm run dev:web` com o `wrangler dev` rodando na 8787
  server: { proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } } },
});
