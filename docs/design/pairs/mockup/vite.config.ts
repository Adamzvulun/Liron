import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const here = import.meta.dirname;
export default defineConfig({
  root: here,
  configFile: false,
  plugins: [react()],
  cacheDir: '/tmp/pairs-mockup-vite',
  server: { port: 5193, strictPort: true, fs: { strict: false } },
});
