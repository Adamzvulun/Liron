import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  define: { __APP_VERSION__: '"zz"' },
  plugins: [react()],
  publicDir: false,
  build: { rolldownOptions: { input: { zz: 'zz.html' } } },
});
