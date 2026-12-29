// Local design lab plus the gated public launch. Locally any loopback host opts in
// via VITE_PREMIUM (or dev); publicly only the exact HTTPS Pages origin and
// /blockgrid-web/ path with VITE_PREMIUM_PUBLIC=on. Explicit off rolls back.
const env = import.meta.env || {};
const loc = globalThis.location || {};
const host = loc.hostname;
const local = ['localhost', '127.0.0.1', '[::1]'].includes(host);
export const localPremium = local
  && (env.VITE_PREMIUM === 'on' || (env.DEV && env.VITE_PREMIUM !== 'off'));
const publicPremium = env.VITE_PREMIUM_PUBLIC === 'on'
  && loc.origin === 'https://yulife1289-dev.github.io'
  && loc.pathname.startsWith('/blockgrid-web/');
export const premium = localPremium || publicPremium;
export const features = Object.freeze({
  preview: premium && env.VITE_PREMIUM_PREVIEW !== 'off',
  feedback: premium && env.VITE_PREMIUM_FEEDBACK !== 'off',
  layout: premium && env.VITE_PREMIUM_LAYOUT !== 'off',
  guest: premium && env.VITE_PREMIUM_GUEST !== 'off',
  // Added UX analytics stay loopback-only regardless of flags or the public launch.
  insights: localPremium && env.VITE_PREMIUM_INSIGHTS === 'on',
});
