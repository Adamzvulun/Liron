import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

export default defineConfig({
  define: { __APP_VERSION__: '"demo"' },
  plugins: [react()],
  build: { outDir: 'dist-demo', rolldownOptions: { input: { demo: resolve('demo.html') } } },
});
