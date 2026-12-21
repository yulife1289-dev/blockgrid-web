// Deterministic, interactive clear-effect scenarios for the preview demo.
// Pure logic only (no React / no ClearEffects import) so it runs under `node --test`
// and never touches tracking/storage/leaderboards. Every move goes through the
// real placeTurn from gameLogic and reads its native feedback descriptor.
//
// Every non-perfect scenario keeps a RESIDUE cell outside any cleared line, so the
// board is never fully emptied by the scripted clear. Without it placeTurn reports
// `perfect`, which overrides the intended single/double/triple/combo tier.
import { BOARD_SIZE, COLORS, EMPTY, placeTurn } from './gameLogic.js';

const idx = (row, col) => row * BOARD_SIZE + col;
const rowCells = (row, from, to) => Array.from({ length: to - from + 1 }, (_, i) => [row, from + i]);
const colCells = (col, from, to) => Array.from({ length: to - from + 1 }, (_, i) => [from + i, col]);

// Prefilled cells get a stable, lively colour so the board reads like real play.
function buildBoard(fills) {
  const board = Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => EMPTY);
  fills.forEach(([row, col]) => { board[idx(row, col)] = (row + col) % COLORS.length; });
  return board;
}

const DOT = [[0, 0]];
const VERTICAL2 = [[0, 0], [1, 0]];
const VERTICAL3 = [[0, 0], [1, 0], [2, 0]];

// A lone filled cell that no scenario clears or lands on — keeps a permanent
// residue so the board never empties into an accidental perfect clear.
const RESIDUE = [0, 0];
const RESIDUE_FAR = [0, 7]; // for scenarios that step on [0,0]

// A step: the piece(s) offered and the intended landing origin that completes a line.
const step = (shapeId, offsets, color, target) => ({ shapeId, offsets, color, target });

// zh-Hant / en labels kept short on purpose — the board is the explanation.
export const SCENARIOS = [
  {
    id: 'perfect',
    label: { 'zh-Hant': '完美清盤', en: 'All clear' },
    fills: [...rowCells(7, 0, 6), ...colCells(7, 0, 6)],
    steps: [step('dot', DOT, 'forest', [7, 7])],
  },
  {
    id: 'single',
    label: { 'zh-Hant': '單線消除', en: 'Single line' },
    fills: [...rowCells(7, 0, 6), [0, 0]], // stray cell so the clear isn't a full board wipe
    steps: [step('dot', DOT, 'sky', [7, 7])],
  },
  {
    id: 'parallel',
    label: { 'zh-Hant': '平行雙線', en: 'Parallel double' },
    fills: [...rowCells(6, 0, 6), ...rowCells(7, 0, 6), RESIDUE],
    steps: [step('vertical2', VERTICAL2, 'coral', [6, 7])],
  },
  {
    id: 'crossing',
    label: { 'zh-Hant': '交叉雙線', en: 'Crossing double' },
    fills: [...rowCells(7, 0, 6), ...colCells(7, 0, 6), [3, 3]],
    steps: [step('dot', DOT, 'mustard', [7, 7])],
  },
  {
    id: 'triple',
    label: { 'zh-Hant': '三線齊消', en: 'Triple clear' },
    fills: [...rowCells(5, 0, 6), ...rowCells(6, 0, 6), ...rowCells(7, 0, 6), RESIDUE],
    steps: [step('vertical3', VERTICAL3, 'forest', [5, 7])],
  },
  {
    // Five consecutive clears — combo climbs 1→5, so both the ×3 and ×5 tiers show.
    id: 'combo',
    label: { 'zh-Hant': '連擊 ×5', en: 'Combo ×5' },
    fills: [...[3, 4, 5, 6, 7].flatMap((row) => rowCells(row, 0, 6)), RESIDUE],
    steps: [
      step('dot', DOT, 'coral', [7, 7]),
      step('dot', DOT, 'mustard', [6, 7]),
      step('dot', DOT, 'sky', [5, 7]),
      step('dot', DOT, 'forest', [4, 7]),
      step('dot', DOT, 'coral', [3, 7]),
    ],
  },
  {
    // Two clears build a combo, the third move lands on empty space and resets it.
    id: 'interruption',
    label: { 'zh-Hant': '連擊中斷', en: 'Combo break' },
    fills: [...rowCells(6, 0, 6), ...rowCells(7, 0, 6), RESIDUE_FAR], // step 3 lands on [0,0]
    steps: [
      step('dot', DOT, 'sky', [7, 7]),
      step('dot', DOT, 'coral', [6, 7]),
      step('dot', DOT, 'forest', [0, 0]),
    ],
  },
];

export const defaultScenario = () => SCENARIOS[0];
export const scenarioById = (id) => SCENARIOS.find((scenario) => scenario.id === id) || SCENARIOS[0];

let pieceSeq = 0;
const materialize = (spec) => ({
  id: `${spec.shapeId}-${pieceSeq++}`,
  shape: { id: spec.shapeId, offsets: spec.offsets },
  color: spec.color,
});

// A runnable scenario instance: fresh in-memory practice game + per-step racks/targets.
export function createScenarioRun(scenario) {
  const board = buildBoard(scenario.fills);
  const racks = scenario.steps.map((s) => [materialize(s)]);
  const targets = scenario.steps.map((s) => s.target);
  const game = {
    mode: 'practice', // practice => placeTurn never refills; we script the racks
    ruleVersion: 'v1',
    board,
    tray: racks[0] || [],
    score: 0, combo: 0, moves: 0, lines: 0,
    goalReached: false, over: false,
  };
  return { game, racks, targets };
}

// Apply one real placement. feedback comes straight from placeTurn's native
// descriptor (null when nothing cleared — play(null) cancels any live effect).
export function applyMove(game, piece, row, col) {
  const result = placeTurn(game, piece, row, col);
  if (!result) return { ok: false };
  return {
    ok: true,
    game: result.game,
    feedback: result.feedback,
    linesCleared: result.linesCleared,
  };
}
