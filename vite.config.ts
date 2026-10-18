import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
export default defineConfig({
  plugins: [react()], resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  base: './', build: { outDir: 'dist/webview', assetsInlineLimit: 0,
    rollupOptions: { output: { entryFileNames: 'main.js', chunkFileNames: 'chunks/[name]-[hash].js', assetFileNames: 'assets/[name]-[hash][extname]' } } }
});
