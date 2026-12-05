import { defineConfig } from '@playwright/test';

// Smoke test of the built single file (dist/riser-tool.html), opened from disk.
export default defineConfig({
  testDir: 'tests/smoke',
  testMatch: '**/*.spec.ts',
  reporter: 'list',
  use: { headless: true },
});
