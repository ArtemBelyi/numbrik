import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: {
    tsconfigPaths: true,
  },
  build: {
    outDir: 'dist',
    assetsInlineLimit: 4096,
  },
});
