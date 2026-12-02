import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

import { API, WEB, assertTestEnvironment } from './test/e2e/environment.mjs';

assertTestEnvironment();

const apiRoot = dirname(fileURLToPath(import.meta.url));
const webRoot = resolve(apiRoot, '../web');

export default defineConfig({
  testDir: './test/e2e',
  testMatch: '**/*.spec.mjs',

  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: Boolean(process.env.CI),

  timeout: 90_000,
  globalTimeout: 12 * 60_000,

  expect: {
    timeout: 10_000,
  },

  outputDir: './e2e-results/artifacts',

  reporter: [
    ['list'],
    [
      'html',
      {
        outputFolder: './playwright-report',
        open: 'never',
      },
    ],
    [
      'junit',
      {
        outputFile: './e2e-results/results.xml',
      },
    ],
  ],

  use: {
    baseURL: WEB,
    actionTimeout: 10_000,
    navigationTimeout: 30_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],

  webServer: [
    {
      name: 'NestJS',
      command: 'node dist/main.js',
      cwd: apiRoot,

      // A protected endpoint returning 401 proves the API is running.
      url: `${API}/v1/me`,

      reuseExistingServer: false,
      timeout: 60_000,

      env: {
        ...process.env,
        NODE_ENV: 'test',
      },

      gracefulShutdown: {
        signal: 'SIGTERM',
        timeout: 5_000,
      },

      stdout: 'pipe',
      stderr: 'pipe',
    },
    {
      name: 'Next.js',
      command: 'pnpm exec next start --port 3100',
      cwd: webRoot,
      url: `${WEB}/login`,

      reuseExistingServer: false,
      timeout: 120_000,

      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: '3100',
      },

      gracefulShutdown: {
        signal: 'SIGTERM',
        timeout: 5_000,
      },

      stdout: 'pipe',
      stderr: 'pipe',
    },
  ],
});
