import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './clearEffects.css';
import {
  CELL_ANIM,
  PERFECT_BEAT,
  cellDelay,
  clearDescriptor,
  comboLevel,
  perfectPalette,
} from './clearEffectsCore.js';

// clearEffectsCore.js owns the descriptors, timing budgets, accessible text and
// overlay geometry (pure, React-free, importable under `node --test`). This
// module adds the React hook, Web Audio, haptics and the JSX overlay, and
// re-exports the pure pieces the app and tests consume.
export { clearDescriptor, comboLevel, feedbackText } from './clearEffectsCore.js';

// Tiered base tones (Hz) and envelope. The combo level transposes every note
// (see pitchShift); single=tone, double=harmony, triple=ascending, perfect=chord.
const TIER_SOUND = {
  single: { freq: 300, dur: 0.11, gain: 0.18 },
  double: { freq: 260, dur: 0.14, gain: 0.18 },
  triple: { freq: 220, dur: 0.16, gain: 0.18 },
  perfect: { freq: 294, dur: 0.18, gain: 0.16 },
};

// Haptics per tier. Perfect is two gentle pulses (not a long rumble).
const VIBRATE = {
  single: [12],
  double: [10, 30, 10],
  triple: [14, 22, 14, 22, 20],
  perfect: [14, 40, 14],
};

const SEMITONE = 2 ** (1 / 12);
// Highest combo transposes the whole gesture up by comboLevel semitones.
function pitchShift(combo) {
  return SEMITONE ** comboLevel(combo);
}

let effectSeq = 0;

// --- audio (Web Audio, created lazily inside the play gesture) ----------------

function ensureCtx(ref) {
  const existing = ref.current;
  if (existing && existing.ctx.state !== 'closed') return existing;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ref.current = { ctx: new AC(), nodes: [] };
    return ref.current;
  } catch {
    return null; // unsupported
  }
}

function wood(ctx, nodes, { at, freq, dur, gain, type = 'triangle' }) {
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.6), at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + dur + 0.02);
  osc.onended = () => { try { osc.disconnect(); g.disconnect(); } catch { /* already gone */ } };
  nodes.push({ osc, g });
}

function scheduleNotes(descriptor, { ctx, nodes }) {
  const now = ctx.currentTime;
  try {
    const base = TIER_SOUND[descriptor.tier] || TIER_SOUND.single;
    const shift = pitchShift(descriptor.combo);
    const f = base.freq * shift;
    const note = (at, freq, extra = {}) => wood(ctx, nodes, { at, freq, dur: base.dur, gain: base.gain, ...extra });
    if (descriptor.tier === 'double') {
      // Harmony: root + major third struck together.
      note(now + 0.001, f);
      note(now + 0.001, f * (5 / 4), { gain: base.gain * 0.8 });
    } else if (descriptor.tier === 'triple') {
      // Ascending: three rising notes in sequence.
      [1, 9 / 8, 5 / 4].forEach((r, i) => note(now + 0.001 + i * 0.06, f * r));
    } else if (descriptor.tier === 'perfect') {
      // Chord: root, third, fifth, octave together (no stacked combo accent).
      [1, 5 / 4, 3 / 2, 2].forEach((r, i) => note(now + 0.001, f * r, { gain: base.gain * (0.9 - i * 0.12) }));
    } else {
      // Single tone.
      note(now + 0.001, f);
    }
  } catch { /* scheduling failed; swallow */ }
}

function emitSound(descriptor, ref) {
  const bundle = ensureCtx(ref);
  if (!bundle) return;
  const { ctx } = bundle;
  if (ctx.state === 'running') {
    scheduleNotes(descriptor, bundle);
    return;
  }
  // A delayed gesture unlock belongs only to the move that requested it.
  const request = {};
  const deadline = performance.now() + descriptor.duration;
  bundle.pending = request;
  try {
    ctx.resume().then(() => {
      if (bundle.pending === request && !document.hidden && performance.now() < deadline && ctx.state === 'running') {
        scheduleNotes(descriptor, bundle);
      }
    }).catch(() => {});
  } catch { /* unavailable audio output */ }
}

function stopAudio(ref) {
  const bundle = ref.current;
  if (!bundle) return;
  bundle.pending = null;
  for (const { osc, g } of bundle.nodes.splice(0)) {
    // Disconnect synchronously; the next clear can use the same running context.
    g.disconnect();
    try { osc.stop(); } catch { /* already ended */ }
  }
}

function closeAudio(ref) {
  const bundle = ref.current;
  if (!bundle) return;
  try {
    const p = bundle.ctx.close();
    if (p && typeof p.catch === 'function') p.catch(() => {});
  } catch { /* ignore */ }
  ref.current = null;
}

// --- haptics ------------------------------------------------------------------

function canVibrate() {
  return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function';
}
function emitHaptics(descriptor, activeRef) {
  if (!canVibrate()) return;
  try { navigator.vibrate(VIBRATE[descriptor.tier] || [12]); activeRef.current = true; } catch { /* ignore */ }
}
// Only cancels an in-flight pattern. Never called speculatively (mount / while
// disabled) so we don't emit a needless vibrate(0).
function stopHaptics(activeRef) {
  if (!activeRef.current || !canVibrate()) return;
  try { navigator.vibrate(0); } catch { /* ignore */ }
  activeRef.current = false;
}

// --- hook ---------------------------------------------------------------------

export function useClearEffects({ soundOn, hapticsOn } = {}) {
  const [effect, setEffect] = useState(null);
  const timersRef = useRef([]);
  const audioRef = useRef(null);
  const hapticsActiveRef = useRef(false);

  // Timed clears can happen outside a gesture. A start or resume click can
  // unlock the existing feedback context without making a sound.
  const unlockSound = useCallback(() => {
    if (!soundOn) return;
    const ctx = ensureCtx(audioRef)?.ctx;
    if (ctx?.state === 'suspended') {
      try { ctx.resume().catch(() => {}); } catch { /* unavailable audio output */ }
    }
  }, [soundOn]);

  // Stop transient graphics, timers, in-flight audio and vibration.
  const cancel = useCallback(() => {
    timersRef.current.splice(0).forEach(clearTimeout);
    stopAudio(audioRef);
    stopHaptics(hapticsActiveRef);
    setEffect(null);
  }, []);

  // Event-only: call on an actual clear. Never during render.
  const play = useCallback((feedback) => {
    const descriptor = clearDescriptor(feedback);
    cancel(); // clean rapid interruption — only the latest/highest effect survives
    if (!descriptor || document.hidden) return;
    setEffect({ ...descriptor, id: `ce-${Date.now()}-${(effectSeq += 1)}` });
    timersRef.current.push(setTimeout(() => setEffect(null), descriptor.duration));
    if (soundOn) emitSound(descriptor, audioRef);
    if (hapticsOn) emitHaptics(descriptor, hapticsActiveRef);
  }, [soundOn, hapticsOn, cancel]);

  // Muting is immediate and independent: turning sound off stops audio (and any
  // pending resume) without touching the visual or haptics, and vice versa.
  useEffect(() => { if (!soundOn) stopAudio(audioRef); }, [soundOn]);
  useEffect(() => { if (!hapticsOn) stopHaptics(hapticsActiveRef); }, [hapticsOn]);

  // Backgrounding cancels; unmount cancels and releases the audio context.
  useEffect(() => {
    const onVis = () => { if (typeof document !== 'undefined' && document.hidden) cancel(); };
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
      cancel();
      closeAudio(audioRef);
    };
  }, [cancel]);

  return { effect, play, cancel, unlockSound };
}

// --- overlay ------------------------------------------------------------------

function useReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => setReduced(mq.matches);
    on();
    if (mq.addEventListener) mq.addEventListener('change', on);
    else mq.addListener(on);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', on);
      else mq.removeListener(on);
    };
  }, []);
  return reduced;
}

export function ClearEffectOverlay({ effect, language = 'zh-Hant' }) {
  const reduced = useReducedMotion();

  // Bounded shard burst for 3+ (deterministic, so re-renders don't reshuffle).
  const shards = useMemo(() => {
    if (!effect || effect.tier !== 'triple') return [];
    const cells = effect.cells || [];
    const step = Math.max(1, Math.floor(cells.length / 10));
    const picked = [];
    for (let i = 0; i < cells.length && picked.length < 10; i += step) picked.push(cells[i]);
    return picked.map((c) => ({ ...c, dx: (c.col - 3.5) / 3.5, dy: (c.row - 3.5) / 3.5 }));
  }, [effect]);

  // Exactly 12 palette squares around the perimeter, in the cleared cells'
  // authentic colors, starting after the empty-board beat (see core).
  const palette = useMemo(
    () => (effect && effect.tier === 'perfect' ? perfectPalette(effect.cells) : []),
    [effect],
  );

  if (!effect) return null;
  const { tier, cells = [] } = effect;
  const label = tier === 'perfect' ? (language === 'en' ? 'All clear!' : '全消！') : '';
  // Per-cell animation length so delay + anim stays inside the tier budget.
  const style = { '--ce-dur': `${CELL_ANIM[tier]}ms` };
  if (tier === 'perfect') {
    style['--ce-beat'] = `${PERFECT_BEAT}ms`;
    style['--ce-after-beat'] = `${effect.duration - PERFECT_BEAT}ms`;
  }

  return (
    <div className="clear-effect-overlay" data-tier={tier} data-reduced={reduced ? '' : undefined} style={style} aria-hidden="true">
      <div className="ce-stage" key={effect.id}>
        {tier !== 'perfect' && cells.map((c, i) => (
          <span
            key={`c${i}`}
            className={`ce-cell ce-color-${c.color}`}
            style={{ gridColumn: c.col + 1, gridRow: c.row + 1, '--d': `${cellDelay(effect, c.row, c.col)}ms` }}
          />
        ))}
        {tier === 'triple' && !reduced && shards.map((s, i) => (
          <i
            key={`s${i}`}
            className={`ce-shard ce-color-${s.color}`}
            style={{ gridColumn: s.col + 1, gridRow: s.row + 1, '--dx': s.dx, '--dy': s.dy }}
          />
        ))}
        {tier === 'perfect' && (
          <>
            <div className="ce-perimeter" />
            {palette.map((p, i) => (
              <i
                key={`p${i}`}
                className={`ce-palette ce-color-${p.color}`}
                style={{ gridColumn: p.col + 1, gridRow: p.row + 1, '--d': `${p.d}ms` }}
              />
            ))}
            <span className="ce-label">{label}</span>
          </>
        )}
      </div>
    </div>
  );
}
