import { useLayoutEffect, useEffect, useRef, useState } from 'react';
import './premiumFeedback.css';
import { comboDisplayLevel } from './clearEffectsCore.js';

// Ease-out cubic — matches the board's existing motion language.
function easeOutCubic(t) { return 1 - (1 - t) ** 3; }

// Animated score counter. rAF-driven countup from the previous value to the
// new one; interrupted cleanly when value changes mid-animation. Respects
// prefers-reduced-motion (instant snap, no countup). Caller owns font/size.
export function AnimatedScore({ value }) {
  const spanRef = useRef(null);
  const rafRef = useRef(null);
  const fromRef = useRef(value);

  useLayoutEffect(() => {
    const reduced = typeof window !== 'undefined'
      && !!window.matchMedia
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reduced) {
      fromRef.current = value;
      if (spanRef.current) spanRef.current.textContent = value.toLocaleString();
      return undefined;
    }

    const start = fromRef.current;
    const end = value;
    if (start === end) return undefined;

    const duration = Math.max(100, Math.min(500, Math.abs(end - start) * 0.3));
    const t0 = performance.now();
    spanRef.current.textContent = start.toLocaleString();

    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    function tick(now) {
      const p = Math.min(1, (now - t0) / duration);
      if (spanRef.current) spanRef.current.textContent = Math.round(start + (end - start) * easeOutCubic(p)).toLocaleString();
      if (p < 1) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        fromRef.current = end;
        rafRef.current = null;
      }
    }
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        // Snap to target so the next animation starts from the right value.
        fromRef.current = end;
        if (spanRef.current) spanRef.current.textContent = end.toLocaleString();
      }
    };
  }, [value]);

  return <span ref={spanRef} className="pf-score">{value.toLocaleString()}</span>;
}

// Combo milestone badge. Remounts on each new milestone to restart the entry
// animation (same pattern as .clear-combo in clearEffects.css). Fades out when
// combo resets below 2. Bilingual zh-Hant / en. moves prop accepted for future use.
//
// Visual tiers (via comboDisplayLevel capping):
//   ×2 → bounce | ×3 → glow | ×4 → depth | ×5–9 → badge | ×10+ → special
export function ComboBadge({ combo = 0, moves = 0, language = 'zh-Hant' }) {
  const [fading, setFading] = useState(false);
  const lastComboRef = useRef(combo >= 2 ? combo : 0);
  const prevComboRef = useRef(combo);
  const fadeTimer = useRef(null);

  useEffect(() => {
    const prev = prevComboRef.current;
    prevComboRef.current = combo;

    if (combo >= 2) {
      lastComboRef.current = combo;
      if (fadeTimer.current) { clearTimeout(fadeTimer.current); fadeTimer.current = null; }
      setFading(false);
    } else if (prev >= 2) {
      if (fadeTimer.current) clearTimeout(fadeTimer.current);
      setFading(true);
      fadeTimer.current = setTimeout(() => setFading(false), 300);
    }
  }, [combo]);

  // Cleanup on unmount.
  useEffect(() => () => { if (fadeTimer.current) clearTimeout(fadeTimer.current); }, []);

  if (combo < 2 && !fading) return null;

  const displayCombo = fading ? lastComboRef.current : combo;
  const level = displayCombo > 10 ? 5 : comboDisplayLevel(displayCombo);
  const label = language === 'en' ? `Combo ×${displayCombo}` : `連擊 ×${displayCombo}`;

  return (
    <span
      key={fading ? 'fade' : moves}
      className={`pf-combo pf-combo-${level}${fading ? ' pf-combo-fade' : ''}`}
      data-combo={displayCombo}
    >
      {label}
    </span>
  );
}
