import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './clearEffects.css';
import {
  CELL_ANIM,
  CLEAR_SIGNALS,
  PERFECT_BEAT,
  SIGNAL_HAPTICS,
  cellDelay,
  clearDescriptor,
  comboLevel,
  perfectPalette,
} from './clearEffectsCore.js';

// clearEffectsCore.js owns the descriptors, timing budgets, accessible text and
// overlay geometry (pure, React-free, importable under `node --test`). This
// module adds the React hook, Web Audio, haptics and the JSX overlay, and
// re-exports the pure pieces the app and tests consume.
export { clearDescriptor, comboDisplayLevel, comboLevel, feedbackText } from './clearEffectsCore.js';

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

export function useClearEffects({ soundOn, hapticsOn, assets } = {}) {
  const [effect, setEffect] = useState(null);
  const timersRef = useRef([]);
  const audioRef = useRef(null);
  const assetStop = useRef(null);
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
    assetStop.current?.();
    assetStop.current = null;
    stopAudio(audioRef);
    stopHaptics(hapticsActiveRef);
    setEffect(null);
  }, []);

  const playAsset = useCallback(name => {
    if (!name || typeof assets?.[name] !== 'function') return false;
    try {
      const stop = assets[name]();
      if (typeof stop === 'function') assetStop.current = () => { try { stop(); } catch { /* device lost */ } };
      return true;
    } catch { return false; }
  }, [assets]);

  const pulse = useCallback(pattern => {
    if (!pattern || !canVibrate()) return;
    try { navigator.vibrate(pattern); hapticsActiveRef.current = true; } catch { /* optional */ }
  }, []);

  // Event-only: call on an actual clear. Never during render.
  const play = useCallback((feedback, name) => {
    const descriptor = clearDescriptor(feedback);
    cancel(); // clean rapid interruption — only the latest/highest effect survives
    if (!descriptor || document.hidden) return;
    setEffect({ ...descriptor, id: `ce-${Date.now()}-${(effectSeq += 1)}` });
    timersRef.current.push(setTimeout(() => setEffect(null), descriptor.duration));
    if (soundOn && !playAsset(name)) emitSound(descriptor, audioRef);
    if (hapticsOn) {
      if (SIGNAL_HAPTICS[name]) pulse(SIGNAL_HAPTICS[name]);
      else emitHaptics(descriptor, hapticsActiveRef);
    }
  }, [soundOn, hapticsOn, cancel, playAsset, pulse]);

  // Muting is immediate and independent: turning sound off stops audio (and any
  // pending resume) without touching the visual or haptics, and vice versa.
  useEffect(() => { if (!soundOn) { assetStop.current?.(); assetStop.current = null; stopAudio(audioRef); } }, [soundOn]);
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

  // One replaceable cue per interaction. A combo can share the clear visual.
  const signal = useCallback((name, feedback) => {
    if (document.hidden) return;
    if (CLEAR_SIGNALS.has(name) || feedback?.lines > 0) {
      play(feedback, name);
      return;
    }
    cancel();
    if (hapticsOn) pulse(SIGNAL_HAPTICS[name]);
    if (soundOn) playAsset(name);
  }, [cancel, hapticsOn, play, playAsset, pulse, soundOn]);

  return { effect, play, cancel, unlockSound, signal };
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

// Fragment count per tier in premium mode (directional source-color particles).
const PREMIUM_FRAG_MAX = { single: 4, double: 8, triple: 16, perfect: 24 };

export function ClearEffectOverlay({ effect, language = 'zh-Hant', premium = false }) {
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

  // Premium: directional source-color fragments (4/8/16/24 max per tier).
  // Stagger 4ms per fragment; budgets verified per-tier in clearEffectsCore.test.js.
  const premiumFragments = useMemo(() => {
    if (!premium || !effect || reduced) return [];
    const cells = effect.cells || [];
    const cap = PREMIUM_FRAG_MAX[effect.tier] ?? 4;
    const max = effect.combo >= 4 || effect.perfect ? cap : Math.ceil(cap * .75);
    const step = Math.max(1, Math.floor(cells.length / max));
    const frags = [];
    for (let i = 0; i < cells.length && frags.length < max; i += step) {
      const c = cells[i];
      const [r,cx] = effect.intersection || [3.5,3.5];
      const reach = effect.combo >= 4 ? 2.4 : 1.6;
      frags.push({ ...c, dx:(c.col-cx)*reach/3.5, dy:(c.row-r)*reach/3.5 });
    }
    return frags;
  }, [premium, effect, reduced]);

  if (!effect) return null;
  const { tier, cells = [], rows = [], cols = [] } = effect;
  const label = tier === 'perfect' ? (language === 'en' ? 'All clear!' : '全消！') : '';
  // Per-cell animation length so delay + anim stays inside the tier budget.
  const style = { '--ce-dur': `${CELL_ANIM[tier]}ms` };
  if (tier === 'perfect') {
    style['--ce-beat'] = `${PERFECT_BEAT}ms`;
    style['--ce-after-beat'] = `${effect.duration - PERFECT_BEAT}ms`;
  }

  return (
    <div
      className="clear-effect-overlay"
      data-tier={tier}
      data-reduced={reduced ? '' : undefined}
      data-premium={premium ? '' : undefined}
      style={style}
      aria-hidden="true"
    >
      <div className="ce-stage" key={effect.id}>
        {tier !== 'perfect' && cells.map((c, i) => (
          <span
            key={`c${i}`}
            className={`ce-cell ce-color-${c.color}`}
            style={{ gridColumn: c.col + 1, gridRow: c.row + 1, '--d': `${cellDelay(effect, c.row, c.col)}ms` }}
          />
        ))}
        {tier === 'triple' && !premium && !reduced && shards.map((s, i) => (
          <i
            key={`s${i}`}
            className={`ce-shard ce-color-${s.color}`}
            style={{ gridColumn: s.col + 1, gridRow: s.row + 1, '--dx': s.dx, '--dy': s.dy }}
          />
        ))}

        {/* Premium: directional fragments, lighting sweeps, ripple */}
        {premium && !reduced && tier !== 'perfect' && (
          <>
            {premiumFragments.map((f, i) => (
              <i
                key={`f${i}`}
                className={`ce-fragment ce-color-${f.color}`}
                style={{ gridColumn: f.col + 1, gridRow: f.row + 1, '--dx': f.dx, '--dy': f.dy, '--d': `${i * 4}ms` }}
              />
            ))}
            {rows.map((r, ri) => (
              <div key={`lr${ri}`} className="ce-lighting" style={{ gridRow: r + 1, gridColumn: '1 / -1' }} />
            ))}
            {cols.map((c, ci) => (
              <div key={`lc${ci}`} className="ce-lighting" style={{ gridColumn: c + 1, gridRow: '1 / -1' }} />
            ))}
            {tier === 'triple' && <div className="ce-ripple" />}
          </>
        )}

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
            {/* Premium perfect: fragments + 4-color perimeter wave; parent owns label */}
            {premium && !reduced && premiumFragments.map((f, i) => (
              <i
                key={`pf${i}`}
                className={`ce-fragment ce-color-${f.color}`}
                style={{ gridColumn: f.col + 1, gridRow: f.row + 1, '--dx': f.dx, '--dy': f.dy, '--d': `${i * 4}ms` }}
              />
            ))}
            {premium && !reduced && <div className="ce-perimeter-wave" />}
            {!premium && <span className="ce-label">{label}</span>}
          </>
        )}
      </div>
    </div>
  );
}
