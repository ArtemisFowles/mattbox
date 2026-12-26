import { defineConfig } from 'vite';

export default defineConfig({
  // Relative, so the build works from any folder on any static host.
  base: './',
  // The voice worker is loaded as a module.
  worker: { format: 'es' },
  // The browser tests serve public/ directly rather than copying 100 MB for each build.
  build: { copyPublicDir: !process.env.E2E },
});
