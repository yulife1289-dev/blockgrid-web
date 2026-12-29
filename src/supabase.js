import { localPremium } from './premium.js';
const env = import.meta.env || {};
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;

// Valid config = both keys present and a parseable URL. Checked synchronously
// without loading the SDK, so unconfigured/invalid setups degrade gracefully and
// preview never pays for an import.
function hasValidConfig() {
  if (!supabaseUrl || !supabaseAnonKey) return false;
  try {
    const url = new URL(supabaseUrl);
    // Local premium pins Supabase to loopback/test hosts; the public launch keeps the
    // existing production config untouched.
    if (localPremium && !["localhost", "127.0.0.1", "[::1]", "blockgrid-test.invalid"].includes(url.hostname)) return false;
    return true;
  } catch {
    return false;
  }
}

export const isSupabaseConfigured = hasValidConfig();

// Memoized, lazy client. The SDK (and @supabase/auth-js's localStorage probe) is
// imported only when an official fetch/submit/flush actually needs a client —
// never at module load. So ?preview=effects stays SDK/storage/network free even
// when real keys are configured. One in-flight promise is shared by concurrent
// callers; a transient import failure is not cached, so the next call retries.
let clientPromise = null;
export function getClient() {
  if (!isSupabaseConfigured) return Promise.resolve(null);
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) =>
        createClient(supabaseUrl, supabaseAnonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        }),
      )
      .catch((err) => {
        clientPromise = null; // transient import failure → allow retry
        throw err;
      });
  }
  return clientPromise;
}
