import { defineConfig, devices } from 'playwright/test';

export default defineConfig({
  testDir: './tests',
  // Each worker has a server of its own, which runs an agent for each thread: more would only wait for each other.
  workers: 3,
  fullyParallel: true,
  forbidOnly: true,
  reporter: 'list',
  // An agent takes a few seconds to start.
  timeout: 45_000,
  expect: { timeout: 15_000 },
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: devices['Desktop Chrome'] }]
});
