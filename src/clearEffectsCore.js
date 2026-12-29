// Pure, React-free core for the clear effects: descriptors, accessible text,
// timing budgets and overlay geometry. Kept JSX/CSS-free so it imports under
// `node --test`; ClearEffects.jsx re-exports everything the app consumes.

// Brand palette order used as the perfect-clear fallback tint.
export const COLORS = ['coral', 'mustard', 'sky', 'forest'];
export const BOARD = 8;

// On-screen lifetime per tier (ms). Authored so the slowest cell — its own
// animation plus its stagger delay — finishes within this budget (see
// CELL_ANIM / DELAY_STEP), so nothing gets clipped by the unmount timer.
export const DURATIONS = { single: 160, double: 280, triple: 400, perfect: 700 };

// Per-cell animation length (ms). Driven into the CSS via --ce-dur so the
// stylesheet and this budget never drift. maxDelay + CELL_ANIM <= DURATIONS.
export const CELL_ANIM = { single: 104, double: 208, triple: 300, perfect: 260 };

// Stagger per geometry unit (ms): sweep index for single / parallel double,
// Chebyshev distance for cross double, centre distance for triple.
export const DELAY_STEP = { single: 8, double: 10, triple: 18 };

// Perfect clear: a short empty-board beat, then the palette squares pop in.
export const PERFECT_BEAT = 90;        // ms the empty board shows before squares
export const PERFECT_PALETTE_STEP = 28; // ms between the 12 palette squares
export const PERFECT_PALETTE_COUNT = 12;

// 0 = no accent; otherwise the badge level that also drives the audio accent.
export function comboLevel(combo = 0) {
  if (combo >= 5) return 5;
  if (combo >= 3) return 3;
  if (combo >= 2) return 2;
  return 0;
}

// Pure: null / no-lines -> null. Otherwise a descriptor the overlay + sensory
// layers both read. `cells` are the cleared cells with their original colors.
export function clearDescriptor(feedback) {
  if (!feedback) return null;
  const rows = feedback.rows || [];
  const cols = feedback.columns || [];
  const lines = feedback.lines ?? rows.length + cols.length;
  const perfect = Boolean(feedback.perfect);
  if (!perfect && lines <= 0) return null;
  const tier = perfect ? 'perfect' : lines >= 3 ? 'triple' : lines === 2 ? 'double' : 'single';
  const cross = tier === 'double' && rows.length >= 1 && cols.length >= 1;
  return {
    tier,
    duration: DURATIONS[tier],
    lines,
    combo: feedback.combo || 0,
    points: feedback.points || 0,
    perfect,
    rows,
    cols,
    cells: Array.isArray(feedback.cells) ? feedback.cells : [],
    cross,
    intersection: cross ? [rows[0], cols[0]] : null,
  };
}

// Accessible summary for the consumer to announce. The recognised headline
// ('全消！' / 'All clear!'), the actual lines, combo>1 and points each appear
// at most once. null / no clear -> empty string.
export function feedbackText(feedback, language = 'zh-Hant') {
  if (!feedback) return '';
  const zh = language !== 'en';
  const lines = feedback.lines ?? (feedback.rows?.length || 0) + (feedback.columns?.length || 0);
  if (!feedback.perfect && lines <= 0) return '';
  const parts = [];
  if (feedback.perfect) parts.push(zh ? '全消！' : 'All clear!');
  if (lines > 0) parts.push(zh ? `清除 ${lines} 條線` : `Cleared ${lines} ${lines === 1 ? 'line' : 'lines'}`);
  if ((feedback.combo || 0) > 1) parts.push(zh ? `連擊 ×${feedback.combo}` : `Combo ×${feedback.combo}`);
  if (feedback.points) parts.push(zh ? `+${feedback.points} 分` : `+${feedback.points} pts`);
  return parts.join(' · ');
}

// Sweep / radiate delay (ms) per cell, bounded so delay + CELL_ANIM[tier] stays
// within DURATIONS[tier]. Parallel doubles sweep along their long axis; crossed
// doubles radiate from the intersection.
export function cellDelay(effect, row, col) {
  const { tier, cross, intersection, rows = [] } = effect;
  if (tier === 'single') {
    const horizontal = rows.length >= 1; // single row -> sweep by column, else by row
    return (horizontal ? col : row) * DELAY_STEP.single;
  }
  if (tier === 'double') {
    if (cross && intersection) {
      return Math.max(Math.abs(row - intersection[0]), Math.abs(col - intersection[1])) * DELAY_STEP.double;
    }
    const horizontal = rows.length >= 1; // two parallel rows -> sweep by column
    return (horizontal ? col : row) * DELAY_STEP.double;
  }
  if (tier === 'triple') {
    return Math.round(Math.max(Math.abs(row - 3.5), Math.abs(col - 3.5)) * DELAY_STEP.triple);
  }
  return 0;
}

// Clockwise ring of perimeter cells for the perfect-clear palette squares.
export function perimeterCells(n = BOARD) {
  const cells = [];
  for (let c = 0; c < n; c += 1) cells.push([0, c]);
  for (let r = 1; r < n; r += 1) cells.push([r, n - 1]);
  for (let c = n - 2; c >= 0; c -= 1) cells.push([n - 1, c]);
  for (let r = n - 2; r >= 1; r -= 1) cells.push([r, 0]);
  return cells;
}

// --- semantic signal API ------------------------------------------------------

// Clear-type signals that route through play() for audio + haptic + visual.
export const CLEAR_SIGNALS = new Set([
  'SingleClear', 'DoubleClear', 'MultiClear', 'PerfectClear',
]);

// Haptic patterns (ms) for non-clear semantic signals.
// Clear signals use VIBRATE tiers from play() — absent here intentionally.
export const SIGNAL_HAPTICS = {
  PiecePickup:      [8],
  PiecePlaced:      [15],
  InvalidPlacement: [25, 50, 25],
  ComboMilestone:   [15, 30, 15],
  PersonalBest:     [20, 50, 20, 50, 20],
};

// Cap combo for visual milestone tier display: 6–9 → 5, 10+ → 10.
export function comboDisplayLevel(combo = 0) {
  if (combo >= 10) return 10;
  if (combo >= 5) return 5;
  return combo;
}

// Authentic pre-clear colors for the perfect palette, falling back to the
// brand order when the cleared cells don't supply enough distinct colors.
export function paletteColors(cells) {
  const cleared = (cells || []).map(cell => cell?.color).filter(color => COLORS.includes(color));
  return [...new Set([...cleared, ...COLORS])];
}

// The 12 perfect-clear palette squares: perimeter position, authentic color,
// and a stagger that starts after the empty-board beat.
export function perfectPalette(cells) {
  const per = perimeterCells();
  const pal = paletteColors(cells);
  return Array.from({ length: PERFECT_PALETTE_COUNT }, (_, i) => {
    const [row, col] = per[Math.round((i * per.length) / PERFECT_PALETTE_COUNT) % per.length];
    return { row, col, color: pal[i % pal.length], d: PERFECT_BEAT + i * PERFECT_PALETTE_STEP };
  });
}
