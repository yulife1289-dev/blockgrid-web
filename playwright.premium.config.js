import base from './playwright.config.js';

export default {
  ...base,
  testMatch: /(premium.*|retention)\.spec\.js$/,
  testIgnore: [],
  webServer: { ...base.webServer, env: { ...base.webServer.env,
    VITE_PREMIUM: 'on', VITE_PREMIUM_PUBLIC: 'on', VITE_EFFECTS_WINNER: 'on', VITE_PREMIUM_INSIGHTS: 'on' } },
};
