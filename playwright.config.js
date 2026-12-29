import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testIgnore: /premium.*\.spec\.js$/,
  testDir: './e2e', timeout: 30000, workers: 2, retries: 0, reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:4189/blockgrid-web/', trace: 'retain-on-failure',
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined },
  projects: [
    { name: 'keyboard', use: { viewport: { width: 1280, height: 900 } } },
    { name: 'touch', use: { ...devices['Pixel 7'], defaultBrowserType: 'chromium' } },
  ],
  webServer: {
    command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4189 --strictPort',
    url: 'http://127.0.0.1:4189/blockgrid-web/', reuseExistingServer: false,
    env: { VITE_SUPABASE_URL: 'https://blockgrid-test.invalid', VITE_SUPABASE_ANON_KEY: 'test-public-key',
      VITE_EXPERIMENT_STAGE: 'baseline', VITE_REPLAY_WINNER: 'on', VITE_DAILY_WINNER: 'on', VITE_POOL_WINNER: 'v2' },
  },
});
