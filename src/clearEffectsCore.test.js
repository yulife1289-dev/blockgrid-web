import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD,
  CELL_ANIM,
  CLEAR_SIGNALS,
  DURATIONS,
  PERFECT_PALETTE_COUNT,
  SIGNAL_HAPTICS,
  cellDelay,
  clearDescriptor,
  comboDisplayLevel,
  comboLevel,
  feedbackText,
  paletteColors,
  perfectPalette,
  perimeterCells,
} from './clearEffectsCore.js';

// --- comboLevel ---------------------------------------------------------------

test('comboLevel buckets to 0 / 2 / 3 / 5', () => {
  assert.equal(comboLevel(0), 0);
  assert.equal(comboLevel(1), 0);
  assert.equal(comboLevel(2), 2);
  assert.equal(comboLevel(4), 3);
  assert.equal(comboLevel(9), 5);
});

// --- clearDescriptor ----------------------------------------------------------

test('clearDescriptor returns null for null / no-line, non-perfect feedback', () => {
  assert.equal(clearDescriptor(null), null);
  assert.equal(clearDescriptor({ rows: [], columns: [], lines: 0 }), null);
});

test('clearDescriptor derives tier and duration from lines', () => {
  assert.equal(clearDescriptor({ rows: [0], columns: [] }).tier, 'single');
  assert.equal(clearDescriptor({ rows: [0, 1], columns: [] }).tier, 'double');
  assert.equal(clearDescriptor({ rows: [0, 1, 2], columns: [] }).tier, 'triple');
  const perfect = clearDescriptor({ rows: [0], columns: [], perfect: true });
  assert.equal(perfect.tier, 'perfect');
  assert.equal(perfect.duration, DURATIONS.perfect);
});

test('clearDescriptor flags a crossed double and its intersection', () => {
  const d = clearDescriptor({ rows: [2], columns: [5] });
  assert.equal(d.tier, 'double');
  assert.equal(d.cross, true);
  assert.deepEqual(d.intersection, [2, 5]);
  const parallel = clearDescriptor({ rows: [0, 1], columns: [] });
  assert.equal(parallel.cross, false);
  assert.equal(parallel.intersection, null);
});

// --- feedbackText -------------------------------------------------------------

test('feedbackText: perfect shows 全消！plus line count, combo and points once', () => {
  const fb = { rows: [0], columns: [], perfect: true, combo: 4, points: 320 };
  const zh = feedbackText(fb, 'zh-Hant');
  assert.equal(zh, '全消！ · 清除 1 條線 · 連擊 ×4 · +320 分');
  // Each part appears exactly once.
  assert.equal(zh.split('全消！').length - 1, 1);
  assert.equal(zh.split('清除').length - 1, 1);
  assert.equal(zh.split('連擊').length - 1, 1);
  assert.equal(zh.split('+320').length - 1, 1);
});

test('feedbackText: English headline is All clear!', () => {
  const en = feedbackText({ rows: [0, 1], columns: [], perfect: true, combo: 2, points: 50 }, 'en');
  assert.equal(en, 'All clear! · Cleared 2 lines · Combo ×2 · +50 pts');
});

test('feedbackText: combo <= 1 and zero points are omitted; empty for no clear', () => {
  assert.equal(feedbackText({ rows: [0], columns: [], combo: 1, points: 0 }, 'en'), 'Cleared 1 line');
  assert.equal(feedbackText(null), '');
  assert.equal(feedbackText({ rows: [], columns: [], lines: 0 }), '');
});

// --- timing budget: delay + animation must fit the tier cap -------------------

function maxCellDelay(effect) {
  let max = 0;
  for (let row = 0; row < BOARD; row += 1) {
    for (let col = 0; col < BOARD; col += 1) {
      max = Math.max(max, cellDelay(effect, row, col));
    }
  }
  return max;
}

test('every tier: max cell delay + CELL_ANIM stays within DURATIONS', () => {
  const cases = {
    single: clearDescriptor({ rows: [0], columns: [] }),
    double: clearDescriptor({ rows: [3], columns: [4] }), // crossed radiates farthest
    triple: clearDescriptor({ rows: [0, 1, 2], columns: [] }),
  };
  for (const [tier, effect] of Object.entries(cases)) {
    const total = maxCellDelay(effect) + CELL_ANIM[tier];
    assert.ok(total <= DURATIONS[tier], `${tier}: ${total}ms exceeds ${DURATIONS[tier]}ms`);
  }
});

test('perfect palette: last square finishes within the 700ms budget', () => {
  const pal = perfectPalette([]);
  const lastStart = Math.max(...pal.map((p) => p.d));
  assert.ok(lastStart + CELL_ANIM.perfect <= DURATIONS.perfect);
});

// --- geometry -----------------------------------------------------------------

test('cellDelay sweeps a single row by column, a single column by row', () => {
  const row = clearDescriptor({ rows: [0], columns: [] });
  assert.equal(cellDelay(row, 0, 0), 0);
  assert.ok(cellDelay(row, 0, 7) > cellDelay(row, 0, 1)); // later columns lag
  const col = clearDescriptor({ rows: [], columns: [0] });
  assert.ok(cellDelay(col, 7, 0) > cellDelay(col, 1, 0)); // later rows lag
});

test('crossed double radiates from the intersection (delay 0 at the crossing)', () => {
  const d = clearDescriptor({ rows: [2], columns: [5] });
  assert.equal(cellDelay(d, 2, 5), 0);
  assert.ok(cellDelay(d, 0, 0) > 0);
});

test('perimeterCells yields the 28-cell clockwise ring with no duplicates', () => {
  const ring = perimeterCells(BOARD);
  assert.equal(ring.length, 4 * BOARD - 4);
  const uniq = new Set(ring.map(([r, c]) => `${r},${c}`));
  assert.equal(uniq.size, ring.length);
  assert.deepEqual(ring[0], [0, 0]); // starts top-left, goes clockwise
});

test('perfectPalette gives cleared colors priority and cycles all four colors across 12 squares', () => {
  const cells = [{ color: 'sky' }, { color: 'coral' }];
  const pal = perfectPalette(cells);
  assert.equal(pal.length, PERFECT_PALETTE_COUNT);
  assert.deepEqual(pal.slice(0, 4).map(p => p.color), ['sky', 'coral', 'mustard', 'forest']);
  assert.deepEqual(pal.map(p => p.color), Array(3).fill(['sky', 'coral', 'mustard', 'forest']).flat());
  for (const p of pal) {
    assert.ok(p.row >= 0 && p.row < BOARD && p.col >= 0 && p.col < BOARD);
  }
});

test('paletteColors falls back to the brand palette when cells have no color', () => {
  assert.deepEqual(paletteColors([]), ['coral', 'mustard', 'sky', 'forest']);
  const mono = [{ color: 'forest' }, { color: 'forest' }];
  assert.deepEqual(paletteColors(mono), ['forest', 'coral', 'mustard', 'sky']);
  assert.equal(perfectPalette(mono).length, 12);
  assert.equal(new Set(perfectPalette(mono).map(p => p.color)).size, 4);
});

// --- semantic signal API ------------------------------------------------------

test('CLEAR_SIGNALS contains exactly the four clear signal names', () => {
  assert.ok(CLEAR_SIGNALS.has('SingleClear'));
  assert.ok(CLEAR_SIGNALS.has('DoubleClear'));
  assert.ok(CLEAR_SIGNALS.has('MultiClear'));
  assert.ok(CLEAR_SIGNALS.has('PerfectClear'));
  assert.equal(CLEAR_SIGNALS.size, 4);
  assert.ok(!CLEAR_SIGNALS.has('PiecePickup'));
  assert.ok(!CLEAR_SIGNALS.has('PersonalBest'));
});

test('SIGNAL_HAPTICS: non-clear signals have array patterns; clear signals absent', () => {
  for (const name of ['PiecePickup', 'PiecePlaced', 'InvalidPlacement', 'ComboMilestone', 'PersonalBest']) {
    assert.ok(Array.isArray(SIGNAL_HAPTICS[name]), `${name} should have an array haptic pattern`);
    assert.ok(SIGNAL_HAPTICS[name].length > 0, `${name} pattern should be non-empty`);
  }
  for (const name of CLEAR_SIGNALS) {
    assert.equal(SIGNAL_HAPTICS[name], undefined, `${name} must not have a haptic pattern — routed via play()`);
  }
});

// --- comboDisplayLevel --------------------------------------------------------

test('comboDisplayLevel caps milestones: 5–9→5, ≥10→10', () => {
  assert.equal(comboDisplayLevel(0), 0);
  assert.equal(comboDisplayLevel(1), 1);
  assert.equal(comboDisplayLevel(2), 2);
  assert.equal(comboDisplayLevel(4), 4);
  assert.equal(comboDisplayLevel(5), 5);
  assert.equal(comboDisplayLevel(9), 5);
  assert.equal(comboDisplayLevel(10), 10);
  assert.equal(comboDisplayLevel(99), 10);
});
