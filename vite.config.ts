import { defineConfig } from 'vite';

// base './' keeps the build static-host-ready (DECISIONS Q10): it can be served from any sub-path.
export default defineConfig({
  base: './',
  build: { target: 'es2022', sourcemap: true },
  server: { port: 5173, strictPort: true },
});
