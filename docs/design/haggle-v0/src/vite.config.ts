import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  root: import.meta.dirname,
  configFile: false,
  plugins: [react()],
  cacheDir: join(tmpdir(), 'haggle-v0-vite'),
  server: { port: 5194, strictPort: true, fs: { strict: false } },
});
