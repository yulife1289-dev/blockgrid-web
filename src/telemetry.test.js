import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createTelemetry,
  buildEvent,
  eventIdFor,
  isAllowedEventType,
  insertSender,
  ALLOWED_EVENTS,
  browserId as defaultBrowserId,
} from './telemetry.js';

function memStore() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

// Capturing sender + factory wired for deterministic, offline-free tests.
function makeHarness(opts = {}) {
  const sent = [];
  let fail = false;
  const sender = async (events) => {
    if (fail) throw new Error('offline');
    sent.push(...events.map((e) => ({ ...e })));
  };
  const t = createTelemetry({
    storage: memStore(),
    sender,
    isQA: () => false, // opt in so events flow
    autoFlush: false,
    now: opts.now,
  });
  return { t, sent, setFail: (v) => { fail = v; } };
}

const CLASSIC = { gameId: 'g1', mode: 'classic', ruleVersion: 'v1', moves: 4, lines: 1, experiment: { stage: 's1', arm: 'A' } };

test('allowlist accepts known events and rejects unknown', () => {
  assert.equal(ALLOWED_EVENTS.size, 11);
  assert.ok(isAllowedEventType('first_move'));
  assert.ok(!isAllowedEventType('nope'));
});

test('buildEvent carries only anonymous fields (no names/board)', () => {
  const e = buildEvent('end', CLASSIC, { success: true }, 'bid-1', '2026-01-01T00:00:00.000Z');
  assert.deepEqual(Object.keys(e).sort(), [
    'arm', 'browser_id', 'challenge_date', 'event_id', 'event_type', 'game_id',
    'lines', 'mode', 'moves', 'occurred_at', 'rule_version', 'stage', 'success',
  ]);
  assert.equal(e.success, true);
  assert.equal(e.stage, 's1');
  assert.ok(!('player_name' in e) && !('board' in e));
});

test('browserId is stable and persisted', () => {
  const store = memStore();
  const t = createTelemetry({ storage: store, isQA: () => false });
  const a = t.browserId();
  const b = t.browserId();
  assert.equal(a, b);
  assert.equal(store.getItem('blockgrid-bid'), a);
});

test('singleton-per-game events dedupe across refresh (no duplicate start)', async () => {
  const { t, sent } = makeHarness();
  assert.equal(t.trackEvent('start', CLASSIC), true);
  assert.equal(t.trackEvent('start', CLASSIC), false); // refresh re-track
  await t.flushEvents();
  assert.equal(sent.filter((e) => e.event_type === 'start').length, 1);
});

test('active_day is once per UTC day per mode, re-fires next day', () => {
  let clock = '2026-03-01T10:00:00.000Z';
  const { t } = makeHarness({ now: () => clock });

  assert.equal(t.trackEvent('active_day', { gameId: 'x', mode: 'classic' }), true);
  assert.equal(t.trackEvent('active_day', { gameId: 'y', mode: 'classic' }), false); // same day/mode
  assert.equal(t.trackEvent('active_day', { gameId: 'z', mode: 'daily' }), true); // other mode counts

  clock = '2026-03-02T09:00:00.000Z';
  assert.equal(t.trackEvent('active_day', { gameId: 'w', mode: 'classic' }), true); // next day
});

test('practice never triggers official active_day/daily_credit', () => {
  const { t } = makeHarness();
  assert.equal(t.trackEvent('active_day', { gameId: 'p', mode: 'practice' }), false);
  assert.equal(t.trackEvent('daily_credit', { gameId: 'p', mode: 'practice' }), false);
  assert.equal(t.trackEvent('practice_start', { gameId: 'p', mode: 'practice' }), true);
});

test('QA on localhost is excluded unless opted in', () => {
  const store = memStore();
  const t = createTelemetry({ storage: store, sender: async () => {}, autoFlush: false, isQA: undefined });
  // no location in node → treated as local → excluded
  assert.equal(t.trackEvent('visit', { gameId: 'v' }), false);
  store.setItem('blockgrid-telemetry-optin', '1');
  assert.equal(t.trackEvent('visit', { gameId: 'v' }), true);
});

test('offline queue retains events with occurred_at, flushes on reconnect', async () => {
  const when = '2026-05-05T05:05:05.000Z';
  const h = makeHarness({ now: () => when });
  h.setFail(true);
  h.t.trackEvent('end', CLASSIC, { success: false });
  await h.t.flushEvents(); // fails → retained
  assert.equal(h.sent.length, 0);
  assert.equal(h.t._queue().length, 1);

  h.setFail(false);
  await h.t.flushEvents(); // reconnect
  assert.equal(h.sent.length, 1);
  assert.equal(h.sent[0].occurred_at, when); // original occurrence preserved
  assert.equal(h.t._queue().length, 0);
});

test('offline queue is bounded (drops oldest past the limit)', () => {
  const { t } = makeHarness();
  for (let i = 0; i < 260; i += 1) {
    // repeatable event type so each gets a unique id and actually enqueues
    t.trackEvent('resume', { gameId: `g${i}`, mode: 'classic' });
  }
  assert.equal(t._queue().length, 200);
});

test('eventIdFor keeps daily credit per-day-per-mode and games per-game', () => {
  const day = '2026-07-07T00:00:00.000Z';
  assert.equal(eventIdFor('start', { gameId: 'g' }, 'b', day), 'g:start');
  assert.equal(
    eventIdFor('active_day', { mode: 'daily' }, 'b', day),
    'b:active_day:2026-07-07:daily',
  );
});

test('daily active_day/credit attribute to the challenge date on a post-midnight finish', () => {
  const lateNextDay = '2026-03-02T00:05:00.000Z'; // just past midnight UTC
  const { t } = makeHarness({ now: () => lateNextDay });
  const daily = { gameId: 'd1', mode: 'daily', challengeDate: '2026-03-01' };

  assert.equal(t.trackEvent('active_day', daily), true);
  const e = t._queue().find((x) => x.event_type === 'active_day');
  assert.equal(e.occurred_at, lateNextDay);
  assert.equal(e.challenge_date, '2026-03-01');
  assert.equal(e.event_id, `${e.browser_id}:active_day:2026-03-02:daily`);

  // same challenge played again (e.g. before midnight on another device/tab) must dedupe
  assert.equal(t.trackEvent('active_day', daily), false);
});

test('resume dedupes across a same-day refresh but re-fires the next day', () => {
  let clock = '2026-04-01T10:00:00.000Z';
  const { t } = makeHarness({ now: () => clock });
  const g = { gameId: 'r1', mode: 'classic' };
  assert.equal(t.trackEvent('resume', g), true);
  assert.equal(t.trackEvent('resume', g), false); // refresh same day
  clock = '2026-04-02T09:00:00.000Z';
  assert.equal(t.trackEvent('resume', g), true); // genuine return next day
});

test('practice_start and practice_end are both allowed and carry the parent experiment', () => {
  const { t } = makeHarness();
  const practice = { gameId: 'p1', mode: 'practice', experiment: { stage: 'pool', arm: 'treatment' } };
  assert.equal(t.trackEvent('practice_start', practice), true);
  assert.equal(t.trackEvent('practice_end', practice), true);
  const q = t._queue();
  const ps = q.find((e) => e.event_type === 'practice_start');
  const pe = q.find((e) => e.event_type === 'practice_end');
  assert.ok(ps && pe);
  assert.deepEqual([ps.stage, ps.arm], ['pool', 'treatment']);
  assert.deepEqual([pe.stage, pe.arm], ['pool', 'treatment']);
});

test('explicit QA opt-out excludes on any host', () => {
  const store = memStore();
  const t = createTelemetry({ storage: store, sender: async () => {}, autoFlush: false, isQA: () => false });
  assert.equal(t.trackEvent('visit', { gameId: 'v' }), true); // included normally
  store.setItem('blockgrid-telemetry-optout', '1');
  assert.equal(t.trackEvent('visit', { gameId: 'v2' }), false); // explicit opt-out wins
});

test('browserId stays stable when storage is denied', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const throwing = {
    getItem() { throw new Error('denied'); },
    setItem() { throw new Error('denied'); },
    removeItem() { throw new Error('denied'); },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: throwing, configurable: true });
  try {
    const t = createTelemetry({ sender: async () => {}, isQA: () => false, autoFlush: false });
    const a = t.browserId();
    assert.equal(a, t.browserId()); // stable across calls on the in-memory fallback
    assert.ok(a && a.length > 0);
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});

test('flush drops only acknowledged ids, keeping events enqueued during the send', async () => {
  const store = memStore();
  let release;
  const gate = new Promise((r) => { release = r; });
  const sent = [];
  const sender = async (events) => { await gate; sent.push(...events); return events.map((e) => e.event_id); };
  const t = createTelemetry({ storage: store, sender, isQA: () => false, autoFlush: false });

  t.trackEvent('visit', { gameId: 'a' });
  const flushing = t.flushEvents();        // reads batch [a], then awaits the gate
  t.trackEvent('visit', { gameId: 'b' });  // enqueued during the in-flight send
  release();
  await flushing;

  const q = t._queue();
  assert.equal(q.length, 1);
  assert.equal(q[0].game_id, 'b'); // b survived; a was acknowledged and removed
  assert.equal(sent.length, 1);
});

test('default export is lazy: no module-load storage writes; first use keeps an existing sentinel', () => {
  // Importing telemetry.js (done at top of file) must not have instantiated the default
  // instance — so the probe never ran yet. Now install storage with a pre-existing value
  // at the probe key; first use must detect storage without clobbering that value.
  const map = new Map([['__bg_t__', 'preexisting']]);
  const writes = [];
  const fakeLS = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { writes.push(k); map.set(k, String(v)); },
    removeItem: (k) => { writes.push(k); map.delete(k); },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: fakeLS, configurable: true });
  try {
    const id = defaultBrowserId(); // first official use → builds instance, probes storage
    assert.ok(id && id.length > 0);
    assert.equal(map.get('__bg_t__'), 'preexisting'); // sentinel survives the probe
    assert.ok(writes.includes('blockgrid-bid')); // proves first-use actually ran through storage
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});

test('a send acking nothing (client not yet loaded) retains the queue and flushes on the retry', async () => {
  // Mirrors the default instance's lazySender: a transient client-load failure acks
  // nothing (returns []), so the batch must stay queued and the next flush delivers it.
  const store = memStore();
  let ready = false;
  const sent = [];
  const sender = async (events) => {
    if (!ready) return []; // client unavailable → nothing landed
    sent.push(...events);
    return events.map((e) => e.event_id);
  };
  const t = createTelemetry({ storage: store, sender, isQA: () => false, autoFlush: false });

  t.trackEvent('visit', { gameId: 'a' });
  await t.flushEvents(); // client not ready → retained
  assert.equal(sent.length, 0);
  assert.equal(t._queue().length, 1);

  ready = true;
  await t.flushEvents(); // retry delivers
  assert.equal(sent.length, 1);
  assert.equal(t._queue().length, 0);
});

test('insertSender treats 23505 as success and stops on a hard error', async () => {
  const seen = [];
  const client = {
    from: () => ({
      insert: async (row) => {
        seen.push(row.event_id);
        if (row.event_id === 'dup') return { error: { code: '23505' } }; // already stored → success
        if (row.event_id === 'net') return { error: { code: '08006' } }; // connection failure → stop
        return { error: null };
      },
    }),
  };
  const send = insertSender(client);
  const acked = await send([{ event_id: 'a' }, { event_id: 'dup' }, { event_id: 'net' }, { event_id: 'z' }]);
  assert.deepEqual(acked, ['a', 'dup']); // a ok, dup 23505 ok, net stops the batch
  assert.deepEqual(seen, ['a', 'dup', 'net']); // z never attempted — stays queued
});
