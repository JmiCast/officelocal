import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './specs',
  // The editors are heavy: one at a time keeps timings stable.
  workers: 1,
  timeout: 120_000,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
