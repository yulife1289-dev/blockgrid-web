import { getClient, isSupabaseConfigured } from './supabase.js';

// Anonymous, insert-only retention telemetry. No player names, no board state —
// only the fields below ever leave the browser.
export const ALLOWED_EVENTS = new Set([
  'visit', 'start', 'first_move', 'resume', 'eligible', 'end',
  'practice_start', 'practice_end', 'daily_credit', 'daily_continue', 'active_day',
]);

export const UX_EVENTS = new Set(['first_pickup','first_clear','first_combo','invalid_drop',
  'placement_cancelled','drag_start','drop_valid','multi_clear','perfect_clear','personal_best','replay_started','practice_offered','session_summary']);
export const UX_ONCE = new Set(['first_pickup','first_clear','first_combo','personal_best','replay_started','practice_offered','session_summary']);

// At most once per game — a page refresh must not double-count official starts/ends.
const SINGLETON_PER_GAME = new Set([
  'start', 'end', 'first_move', 'eligible', 'practice_start', 'practice_end', 'daily_continue',
]);
// At most once per UTC day per mode — retention credit (daily vs classic kept apart).
const DAILY_PER_MODE = new Set(['active_day', 'daily_credit']);
// Practice is never official: these are blocked for practice games.
const NON_PRACTICE_ONLY = new Set(['active_day', 'daily_credit']);

const QUEUE_KEY = 'blockgrid-telemetry-queue';
const SEEN_KEY = 'blockgrid-telemetry-seen';
const BROWSER_KEY = 'blockgrid-bid';
const OPTIN_KEY = 'blockgrid-telemetry-optin';
const OPTOUT_KEY = 'blockgrid-telemetry-optout'; // explicit QA opt-out, honored on any host
const QUEUE_LIMIT = 200; // bounded offline queue; drops oldest past 200
const SEEN_LIMIT = 1000; // bound the dedupe set too

export function isAllowedEventType(type) {
  return ALLOWED_EVENTS.has(type);
}

// Events whose event_id is stable (deduped) rather than per-occurrence.
function isDeduped(type) {
  return UX_ONCE.has(type) || SINGLETON_PER_GAME.has(type) || DAILY_PER_MODE.has(type) || type === 'resume';
}

function utcDay(iso) {
  return String(iso).slice(0, 10); // ISO strings are UTC → YYYY-MM-DD
}

function isDay(v) {
  return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

// Daily credit/active-day belong to the challenge being played, not the wall clock —
// a finish just past midnight UTC must still count for that challenge's date.
function creditDay(game, occurredAt) {
  return game?.mode === 'daily' && isDay(game?.challengeDate) ? game.challengeDate : utcDay(occurredAt);
}

export function eventIdFor(type, game, browserId, occurredAt) {
  const gameId = game?.gameId || 'none';
  if (SINGLETON_PER_GAME.has(type) || UX_ONCE.has(type)) return `${gameId}:${type}`;
  if (DAILY_PER_MODE.has(type)) return `${browserId}:${type}:${type === 'daily_credit' ? creditDay(game, occurredAt) : utcDay(occurredAt)}:${game?.mode || 'none'}`;
  // resume: once per game per UTC day — a page refresh must not count a fresh resume.
  if (type === 'resume') return `${gameId}:resume:${utcDay(occurredAt)}`;
  // truly repeatable (visit): unique per occurrence
  return `${browserId}:${type}:${occurredAt}:${Math.random().toString(36).slice(2, 8)}`;
}

export function buildEvent(type, game = {}, extra = {}, browserId, occurredAt) {
  const exp = game.experiment || {};
  return {
    event_id: eventIdFor(type, game, browserId, occurredAt),
    browser_id: browserId,
    event_type: type,
    game_id: game.gameId ?? null,
    mode: game.mode ?? null,
    rule_version: game.ruleVersion ?? null,
    moves: Number.isInteger(game.moves) ? game.moves : null,
    lines: Number.isInteger(game.lines) ? game.lines : null,
    stage: exp.stage ?? null,
    arm: exp.arm ?? null,
    success: typeof extra.success === 'boolean' ? extra.success : null,
    challenge_date: game.mode === 'daily' && isDay(game.challengeDate) ? game.challengeDate : null,
    occurred_at: occurredAt,
  };
}

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

function safeStorage() {
  try {
    const ls = globalThis.localStorage;
    const probe = '__bg_t__';
    const had = ls.getItem(probe); // preserve any existing value — never clobber a real sentinel
    ls.setItem(probe, '1');
    if (had === null) ls.removeItem(probe);
    else ls.setItem(probe, had); // restore prior value exactly
    return ls;
  } catch {
    return memoryStorage(); // storage blocked/absent → in-memory, stable for the session
  }
}

export function createTelemetry({
  storage = safeStorage(),
  sender,
  now = () => new Date().toISOString(),
  isQA,
  extended = false,
  autoFlush = true,
} = {}) {
  const queueKey = extended ? QUEUE_KEY + "-ux" : QUEUE_KEY;
  const seenKey = extended ? SEEN_KEY + "-ux" : SEEN_KEY;
  const readJson = (key, fallback) => {
    try {
      const raw = storage.getItem(key);
      const decoded = raw ? JSON.parse(raw) : fallback;
      if (!Array.isArray(decoded)) return fallback;
      if (key === seenKey) return decoded.filter(item => typeof item === 'string').slice(-SEEN_LIMIT);
      return decoded.filter(item => item && typeof item.event_id === 'string'
        && (extended ? UX_EVENTS : ALLOWED_EVENTS).has(item.event_type)).slice(-QUEUE_LIMIT);
    } catch {
      return fallback;
    }
  };
  const writeJson = (key, value) => {
    try { storage.setItem(key, JSON.stringify(value)); } catch { /* ignore */ }
  };

  function browserId() {
    let id;
    try { id = storage.getItem(BROWSER_KEY); } catch { return 'storage-unavailable'; }
    if (!id) {
      id = globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try { storage.setItem(BROWSER_KEY, id); } catch { /* ignore */ }
    }
    return id;
  }

  function qaExcluded() {
    try { return isExcluded(); } catch { return true; }
  }
  function isExcluded() {
    if (storage.getItem(OPTOUT_KEY) === '1') return true; // explicit opt-out wins everywhere
    if (typeof isQA === 'function') return isQA();
    const host = globalThis.location?.hostname ?? '';
    const local = host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '';
    const optIn = storage.getItem(OPTIN_KEY) === '1';
    return local && !optIn; // QA (localhost) opted out by default
  }

  function enqueue(event) {
    const seen = new Set(readJson(seenKey, []));
    if (seen.has(event.event_id)) return false; // deduped event already emitted — idempotent
    const queue = readJson(queueKey, []);
    if (queue.some((e) => e.event_id === event.event_id)) return false; // already queued

    queue.push(event);
    while (queue.length > QUEUE_LIMIT) queue.shift();
    writeJson(queueKey, queue);

    if (isDeduped(event.event_type)) {
      seen.add(event.event_id);
      writeJson(seenKey, [...seen].slice(-SEEN_LIMIT));
    }
    return true;
  }

  let sending;
  let pendingFlush = false;
  function flushEvents() {
    if (!sender || qaExcluded()) return Promise.resolve();
    pendingFlush = true;
    if (!sending) sending = (async () => {
      while (pendingFlush && !qaExcluded()) {
        pendingFlush = false;
        await drain();
      }
    })().catch(() => {}).finally(() => { sending = null; });
    return sending;
  }
  async function drain() {
    if (globalThis.navigator && globalThis.navigator.onLine === false) return; // offline → retain
    const batch = readJson(queueKey, []);
    if (batch.length === 0) return;
    let acked;
    try {
      acked = await sender(batch);
    } catch {
      return; // keep whole batch for retry; occurred_at already captured so retries stay accurate
    }
    // Re-read before writing: events may have been enqueued during the await (same tab)
    // or by another tab. Remove only the ids the sender acknowledged — never clobber.
    const ackedSet = new Set(acked ?? batch.map((e) => e.event_id));
    const current = readJson(queueKey, []);
    writeJson(queueKey, current.filter((e) => !ackedSet.has(e.event_id)));
  }

  function trackEvent(type, game = {}, extra = {}) {
    if (extended ? !UX_EVENTS.has(type) || !['classic','daily'].includes(game.mode) : !isAllowedEventType(type)) return false;
    if (NON_PRACTICE_ONLY.has(type) && game.mode === 'practice') return false;
    if (qaExcluded()) return false;

    const event = buildEvent(type, game, extra, browserId(), now());
    if (extended && type === 'session_summary' && Number.isSafeInteger(extra.maxCombo) && extra.maxCombo >= 0) {
      event.max_combo = extra.maxCombo;
    }
    const added = enqueue(event);
    if (added && autoFlush) flushEvents();
    return added;
  }

  return {
    trackEvent,
    flushEvents,
    browserId,
    _queue: () => readJson(queueKey, []), // test seam
  };
}

// Insert-only sender. No .select() ⇒ return=minimal ⇒ no SELECT privilege needed
// (clients have INSERT only). .upsert(onConflict) would require SELECT on the conflict
// columns even for DO NOTHING, which we don't grant. Insert one row at a time and treat
// a unique_violation (23505) as success — it means the event_id is already stored.
// Returns the acknowledged event_ids so the queue drops only what truly landed.
export function insertSender(client) {
  return async (events) => {
    const acked = [];
    for (const event of events) {
      const { error } = await client.from('telemetry_events').insert(event);
      if (!error || error.code === '23505') acked.push(event.event_id);
      else break; // hard failure (e.g. network) — stop, keep the rest queued for retry
    }
    return acked;
  };
}

// Loads the Supabase client on the first real send only — never at import or during
// preview. A transient client-load failure acks nothing, so the batch stays queued
// and the next flush retries. getClient memoizes, so the wrapped sender is built once.
let realSender = null;
async function lazySender(events) {
  if (!realSender) {
    let client;
    try {
      client = await getClient();
    } catch {
      return []; // keep queued for retry
    }
    if (!client) return [];
    realSender = insertSender(client);
  }
  return realSender(events);
}

// Lazy: importing this module must not touch storage or the network. The default
// instance (and its safeStorage probe) is built on first official track/flush/browserId,
// so a standalone preview that merely imports telemetry stays side-effect free.
let instance;
function getInstance() {
  if (!instance) {
    instance = createTelemetry({ sender: isSupabaseConfigured ? lazySender : null });
  }
  return instance;
}

export function trackEvent(type, game, extra) {
  return getInstance().trackEvent(type, game, extra);
}
export function flushEvents() {
  return getInstance().flushEvents();
}
export function browserId() {
  return getInstance().browserId();
}
