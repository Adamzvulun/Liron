import { defineConfig } from 'vitest/config';

// The race tests need a real Postgres (RACES_DATABASE_URL), so `npm test` doesn't list them
// (docs/process/CI.md, ADR 0075).
export default defineConfig({
  test: { include: ['supabase/races/**/*.test.ts'], hookTimeout: 60_000 },
});
