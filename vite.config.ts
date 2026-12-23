import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `base` must match how GitHub Pages serves the site.
//   - https://<user>.github.io/page/      -> base: '/page/'
//   - https://<user>.github.io/           -> base: '/'
//   - custom domain                       -> base: '/'
// Override without editing this file:  PAGE_BASE=/ npm run build
export default defineConfig({
  base: process.env.PAGE_BASE ?? '/page/',
  plugins: [react()],
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2020',
  },
});
