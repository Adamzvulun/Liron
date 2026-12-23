import { defineConfig, devices } from '@playwright/test';
const PORT = Number(process.env.E2E_PORT ?? 4236);
export default defineConfig({
  testDir: './demo-play',
  testMatch: '*.spec.ts',
  fullyParallel: true,
  reporter: 'list',
  timeout: 90_000,
  use: { baseURL: `http://localhost:${PORT}`, ...devices['Desktop Chrome'] },
  webServer: {
    command: `npx vite build -c vite.demo.config.ts && npx vite preview -c vite.demo.config.ts --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/demo.html`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
});
