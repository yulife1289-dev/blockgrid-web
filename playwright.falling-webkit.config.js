import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config.js';

// Keep the falling-mode helpers on their touch path in WebKit as well.
export default defineConfig({
  ...base,
  testMatch: /falling-preview\.spec\.js$/,
  use: { ...base.use, channel: undefined },
  projects: [{ name: 'touch', use: { ...devices['iPhone 13'], browserName: 'webkit' } }],
});
