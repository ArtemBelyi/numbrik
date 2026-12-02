import { defineConfig } from 'vite';

// base: './' — все пути в сборке относительные, иначе игра
// не загрузится внутри iframe Яндекс Игр (план, этап 0.2).
export default defineConfig({
  base: './',
  build: {
    // Цель — бандл до 300 КБ: никаких внешних CDN и шрифтов.
    assetsInlineLimit: 4096,
  },
});
