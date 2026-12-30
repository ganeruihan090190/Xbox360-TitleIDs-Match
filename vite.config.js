import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // './' bikin hasil build bisa di-deploy di root maupun subpath (mis. GitHub Pages)
  base: './',
  plugins: [tailwindcss()],
  server: {
    port: 5173,
    open: false,
  },
});
