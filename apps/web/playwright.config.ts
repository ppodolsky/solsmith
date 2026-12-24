import { defineConfig, devices } from '@playwright/test';

// Locally, an installed Google Chrome can be used with PW_CHANNEL=chrome; CI installs Chromium.
const channel = process.env.PW_CHANNEL;

export default defineConfig({
  testDir: 'e2e',
  // without a graphics card a page stands still for seconds when it leaves a 3D view
  timeout: process.env.CI ? 60_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5_000 },
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:4173${process.env.BASE_PATH ?? '/'}`,
    trace: 'retain-on-failure',
    timezoneId: 'UTC',
    ...(channel ? { channel } : {}),
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], ...(channel ? { channel } : {}) } },
    { name: 'phone', use: { ...devices['Pixel 7'], ...(channel ? { channel } : {}) } },
  ],
  webServer: {
    command: 'pnpm preview --port 4173 --strictPort',
    url: `http://localhost:4173${process.env.BASE_PATH ?? '/'}`,
    reuseExistingServer: !process.env.CI,
  },
});
