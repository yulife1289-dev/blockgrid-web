import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_SIZE,
  EMPTY,
  SHAPES,
  canPlace,
  createGame,
  placeTurn,
  scoreTurn,
  solveRack,
  createPracticeGame,
  shapesForRule,
} from './gameLogic.js';
import { optionsFor, retryOptionsFor } from './rollout.js';

const dot = (id = 'dot-x') => ({ id, shape: SHAPES[0], color: 'coral' });
const emptyBoard = () => Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => EMPTY);

// Replay a placement list through the real engine (practice mode = no refill) to
// prove placements are legal and to observe actual clears.
function replay(board, pieces, placements) {
  let game = {
    mode: 'practice', board: [...board], tray: pieces.map((p) => ({ ...p })),
    score: 0, combo: 0,
  };
  let clears = 0;
  for (const { pieceId, row, col } of placements) {
    const piece = game.tray.find((p) => p.id === pieceId);
    const next = placeTurn(game, piece, row, col);
    assert.ok(next, `placement ${pieceId} @ ${row},${col} should be legal`);
    clears += next.linesCleared;
    game = next.game;
  }
  return { game, clears };
}

test('(legacy) shapesForRule: v2 adds short lines/verticals, v1 keeps the original set', () => {
  const v1 = shapesForRule('v1', 'legacy').map((s) => s.id);
  const v2 = shapesForRule('v2', 'legacy').map((s) => s.id);
  for (const id of ['line2', 'vertical2', 'vertical3']) {
    assert.equal(v1.includes(id), false);
    assert.equal(v2.includes(id), true);
  }
  assert.equal(v2.includes('line3'), true);
});

test('v2 classic deal is reproducible from the same seedKey', () => {
  const opts = { ruleVersion: 'v2', seedKey: 'seed-42' };
  const a = createGame('classic', opts);
  const b = createGame('classic', opts);
  assert.deepEqual(a.tray.map((p) => p.id), b.tray.map((p) => p.id));
  assert.deepEqual(a.tray.map((p) => p.color), b.tray.map((p) => p.color));
});

// Production bug guard: classic v2 must never offer a bar and its transpose
// (same length, both directions) in one tray. Checks initial deal AND engine
// refills, across the live standard28 catalog and the legacy pool. Lives below
// the geometry helpers, so it is defined after them (see end of file).

test('createGame stores retention counters and a classic rack snapshot', () => {
  const game = createGame('classic', { ruleVersion: 'v2', challengeDate: '2026-12-20', dailyGoal: true });
  assert.equal(game.ruleVersion, 'v2');
  assert.equal(game.challengeDate, '2026-12-20');
  assert.equal(game.dailyGoal, true);
  assert.equal(game.moves, 0);
  assert.equal(game.lines, 0);
  assert.equal(game.goalReached, false);
  assert.ok(game.lastRack);
  assert.equal(game.lastRack.tray.length, 3);
  assert.notEqual(game.lastRack.tray, game.tray); // independent copy
});

test('placeTurn increments moves/lines and patches missing legacy counters', () => {
  const legacy = { mode: 'classic', board: emptyBoard(), tray: [dot()], score: 0, combo: 0 };
  const next = placeTurn(legacy, legacy.tray[0], 3, 3);
  assert.ok(next);
  assert.equal(next.game.moves, 1);
  assert.equal(next.game.lines, 0);
  assert.equal(next.game.goalReached, false);
});

test('dailyGoal: clearing the fifth line at move 20 is success and play continues', () => {
  const board = emptyBoard();
  for (let c = 0; c < 7; c += 1) board[c] = 0; // row 0, cols 0-6 pre-filled
  const game = {
    mode: 'daily', dailyGoal: true, board, tray: [dot()],
    score: 0, combo: 0, moves: 19, lines: 4, goalReached: false,
  };
  const next = placeTurn(game, game.tray[0], 0, 7); // completes row 0
  assert.equal(next.game.moves, 20);
  assert.equal(next.linesCleared, 1);
  assert.equal(next.game.goalReached, true);
  assert.equal(next.game.over, false); // continuation allowed after success
});

test('dailyGoal: no clear by move 20 ends the run', () => {
  const game = {
    mode: 'daily', dailyGoal: true, board: emptyBoard(), tray: [dot('keep')],
    score: 0, combo: 0, moves: 19, lines: 4, goalReached: false,
  };
  const next = placeTurn(game, game.tray[0], 4, 4); // no line completed, board open
  assert.equal(next.game.moves, 20);
  assert.equal(next.game.goalReached, false);
  assert.equal(next.game.over, true);
});

test('solveRack solves an open rack and reports null when it cannot fit', () => {
  const open = { board: emptyBoard(), tray: [dot('a'), dot('b'), dot('c')] };
  const solution = solveRack(open);
  assert.ok(solution);
  assert.equal(solution.length, 3);
  const { game } = replay(open.board, open.tray, solution);
  assert.equal(game.tray.length, 0);

  const full = emptyBoard().map(() => 0);
  assert.equal(solveRack({ board: full, tray: [dot('a')] }), null);
});

test('solveRack uses actual simultaneous clears to free space', () => {
  const board = emptyBoard();
  for (let c = 0; c < BOARD_SIZE; c += 1) board[c] = 0; // row 0 full except...
  board[0] = EMPTY;
  board[1] = EMPTY; // (0,0) and (0,1) open — a square2 there completes row 0
  const square2 = { id: 'sq', shape: SHAPES.find((s) => s.id === 'square2'), color: 'sky' };
  const snapshot = { board, tray: [square2, dot('d1'), dot('d2')] };
  const solution = solveRack(snapshot);
  assert.ok(solution);
  const { clears } = replay(board, snapshot.tray, solution);
  assert.ok(clears > 0, 'expected a real line clear during the solution');
});

test('createPracticeGame replays the rack without refill and leaves parent intact', () => {
  const parent = createGame('classic', { ruleVersion: 'v2', seedKey: 'practice-seed' });
  const practice = createPracticeGame(parent);
  assert.equal(practice.mode, 'practice');
  assert.equal(practice.tray.length, 3);

  // Place every piece; tray must empty and never refill, then over = true.
  let game = practice;
  while (game.tray.length > 0) {
    const piece = game.tray[0];
    const solution = solveRack({ board: game.board, tray: [piece] });
    assert.ok(solution, 'each remaining piece should fit on an open-ish board');
    const next = placeTurn(game, piece, solution[0].row, solution[0].col);
    game = next.game;
  }
  assert.equal(game.tray.length, 0);
  assert.equal(game.over, true);
  // Parent untouched.
  assert.equal(parent.tray.length, 3);
  assert.equal(parent.board.every((cell) => cell === EMPTY), true);
});

test('(legacy) v2 pool exposes all 8 bar geometries (17 shapes) and deals each of them', () => {
  const shapes = shapesForRule('v2', 'legacy');
  const byId = new Map(shapes.map(shape => [shape.id, shape.offsets]));
  assert.equal(shapes.length, 17);
  assert.equal(byId.size, shapes.length);
  const dealt = new Set();
  for (let n = 0; n < 200; n += 1) {
    createGame('classic', { ruleVersion: 'v2', catalogVersion: 'legacy', seedKey: `bar-${n}` }).tray.forEach((p) => dealt.add(p.shape.id));
  }
  for (const length of [2, 3, 4, 5]) {
    const steps = Array.from({ length }, (_, index) => index);
    assert.deepEqual(byId.get(`line${length}`), steps.map(index => [0, index]));
    assert.deepEqual(byId.get(`vertical${length}`), steps.map(index => [index, 0]));
    assert.ok(dealt.has(`line${length}`) && dealt.has(`vertical${length}`));
  }
});

test('(legacy) v2 rack refill deals long bars in the only direction that fits', () => {
  for (const vertical of [false, true]) {
    // Diagonal gaps prevent completed lines. A single empty edge fits long bars.
    const board = emptyBoard().map((_, index) => {
      const row = Math.floor(index / BOARD_SIZE), col = index % BOARD_SIZE;
      return (row === col || (vertical ? col === 0 : row === 0)) ? EMPTY : 0;
    });
    const [row, col] = vertical ? [1, 5] : [5, 1];
    board[row * BOARD_SIZE + col] = EMPTY;
    const lastPiece = dot();
    const game = { ...createGame('classic', { ruleVersion: 'v2', catalogVersion: 'legacy' }), board, tray: [lastPiece] };
    const seen = new Set();
    for (let score = 0; score < 800; score += 10) {
      const next = placeTurn({ ...game, score }, lastPiece, row, col);
      assert.equal(next.linesCleared, 0);
      for (const piece of next.game.tray) seen.add(piece.shape.id);
    }
    for (const length of [3, 4, 5]) {
      assert.equal(seen.has(`line${length}`), !vertical);
      assert.equal(seen.has(`vertical${length}`), vertical);
    }
  }
});

test('one line never completes the five-line goal and a foreign or terminal move is rejected', () => {
  const game = { ...createGame('daily', { dailyGoal: true }), tray: [dot()] };
  for (let i=0; i<7; i++) game.board[i]=0;
  assert.equal(placeTurn(game, game.tray[0], 0, 7).game.goalReached, false);
  assert.equal(placeTurn(game, dot('foreign'), 0, 7), null);
  assert.equal(placeTurn({ ...game, over: true }, game.tray[0], 0, 7), null);
});

// --- standard28 catalog regression ---------------------------------------
// Geometry-level helpers: a shape is identified by its normalized (translated to
// origin, sorted) offset set, independent of id/order. Transpose swaps row/col.
const norm = (offsets) => {
  const minR = Math.min(...offsets.map(([r]) => r));
  const minC = Math.min(...offsets.map(([, c]) => c));
  return offsets.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
};
const geoKey = (offsets) => JSON.stringify(norm(offsets));
const transpose = (offsets) => offsets.map(([r, c]) => [c, r]);
const isConnected = (offsets) => {
  const cells = new Set(offsets.map(([r, c]) => `${r},${c}`));
  const seen = new Set();
  const stack = [offsets[0]];
  while (stack.length) {
    const [r, c] = stack.pop();
    const k = `${r},${c}`;
    if (seen.has(k)) continue;
    seen.add(k);
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (cells.has(`${r + dr},${c + dc}`)) stack.push([r + dr, c + dc]);
    }
  }
  return seen.size === offsets.length;
};
// Walk real play (any legal placement) so refills come from the engine itself.
const anyCell = (board, piece) => {
  for (let r = 0; r < BOARD_SIZE; r += 1) for (let c = 0; c < BOARD_SIZE; c += 1) if (canPlace(board, piece, r, c)) return [r, c];
  return null;
};
function collectDealt(game, maxMoves, into) {
  let g = game;
  for (const p of g.tray) into.add(geoKey(p.shape.offsets));
  for (let m = 0; m < maxMoves && !g.over; m += 1) {
    const piece = g.tray.find((p) => anyCell(g.board, p));
    if (!piece) break;
    const [row, col] = anyCell(g.board, piece);
    const next = placeTurn(g, piece, row, col);
    if (!next) break;
    g = next.game;
    for (const p of g.tray) into.add(geoKey(p.shape.offsets));
  }
  return g;
}
// Every tray the engine produces during real play: the initial deal plus each
// refill (a placement can only yield a 3-piece tray by refilling an empty one).
function playTrays(game, maxMoves) {
  const trays = [game.tray];
  let g = game;
  for (let m = 0; m < maxMoves && !g.over; m += 1) {
    const piece = g.tray.find((p) => anyCell(g.board, p));
    if (!piece) break;
    const [row, col] = anyCell(g.board, piece);
    const next = placeTurn(g, piece, row, col);
    if (!next) break;
    g = next.game;
    if (g.tray.length === 3) trays.push(g.tray);
  }
  return trays;
}
const BAR_DIRECTIONS = [2, 3, 4, 5].map((len) => ({
  len,
  h: geoKey(Array.from({ length: len }, (_, i) => [0, i])),
  v: geoKey(Array.from({ length: len }, (_, i) => [i, 0])),
}));
const PLUS_GEO = geoKey([[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]]);
const STANDARD_DEALERS = [['classic', 'v1'], ['classic', 'v2'], ['daily', 'v1']];

test('standard27 catalog: 27 distinct connected geometries, unique ids, plus excluded, shared by v1/v2', () => {
  const cat = shapesForRule('v1', 'standard27');
  assert.equal(cat.length, 27);
  assert.equal(new Set(cat.map((s) => s.id)).size, 27, 'ids unique');
  assert.equal(cat.some((s) => s.id === 'plus'), false, 'no plus id');
  const geos = new Set(cat.map((s) => geoKey(s.offsets)));
  assert.equal(geos.size, 27, '27 distinct geometries');
  assert.equal(geos.has(PLUS_GEO), false, 'plus geometry excluded');
  for (const s of cat) assert.ok(isConnected(s.offsets), `${s.id} must be 4-connected`);
  // standard27 is a shared catalog: v2 differs only in dealing weight, not shapes.
  const v2 = new Set(shapesForRule('v2', 'standard27').map((s) => geoKey(s.offsets)));
  assert.deepEqual([...v2].sort(), [...geos].sort());
  // standard27 is the shipped default (shapesForRule with no catalog argument).
  assert.deepEqual(shapesForRule('v1').map((s) => s.id), cat.map((s) => s.id));
});

test('standard27 catalog: bars are balanced by direction for lengths 2..5 (8 bars)', () => {
  const cat = shapesForRule('v1', 'standard27');
  const geos = new Set(cat.map((s) => geoKey(s.offsets)));
  for (const len of [2, 3, 4, 5]) {
    const horizontal = Array.from({ length: len }, (_, i) => [0, i]);
    const vertical = Array.from({ length: len }, (_, i) => [i, 0]);
    assert.ok(geos.has(geoKey(horizontal)), `horizontal bar ${len} present`);
    assert.ok(geos.has(geoKey(vertical)), `vertical bar ${len} present`);
  }
  const isBar = (offsets) => {
    const n = norm(offsets);
    const rows = new Set(n.map((p) => p[0])), cols = new Set(n.map((p) => p[1]));
    return n.length >= 2 && n.length <= 5 && (rows.size === 1 || cols.size === 1);
  };
  assert.equal(cat.filter((s) => isBar(s.offsets)).length, 8, 'exactly 8 bar geometries');
});

test('standard27 catalog: 10 wide, 10 tall, 7 square-bounded geometries', () => {
  const cat = shapesForRule('v1', 'standard27');
  const orient = (offsets) => {
    const n = norm(offsets);
    const rows = Math.max(...n.map((p) => p[0])) + 1;
    const cols = Math.max(...n.map((p) => p[1])) + 1;
    return cols > rows ? 'wide' : rows > cols ? 'tall' : 'equal';
  };
  const counts = cat.reduce((acc, s) => ({ ...acc, [orient(s.offsets)]: (acc[orient(s.offsets)] || 0) + 1 }), {});
  assert.deepEqual(counts, { wide: 10, tall: 10, equal: 7 });
});

test('standard27 catalog: geometry set is closed under transpose', () => {
  const cat = shapesForRule('v1', 'standard27');
  const geos = new Set(cat.map((s) => geoKey(s.offsets)));
  for (const s of cat) assert.ok(geos.has(geoKey(transpose(s.offsets))), `${s.id} transpose must be in catalog`);
});

test('standard27 catalog retains every legacy v1 (12) and v2 (17) geometry', () => {
  const geos = new Set(shapesForRule('v1', 'standard27').map((s) => geoKey(s.offsets)));
  for (const rule of ['v1', 'v2']) {
    for (const s of shapesForRule(rule, 'legacy')) {
      assert.ok(geos.has(geoKey(s.offsets)), `legacy ${rule} ${s.id} geometry retained`);
    }
  }
});

test('standard28 remains the verbatim 28-shape pool with the plus for started saves', () => {
  const cat = shapesForRule('v1', 'standard28');
  assert.equal(cat.length, 28);
  assert.equal(cat.some((s) => s.id === 'plus'), true, 'plus retained');
  const geos = new Set(cat.map((s) => geoKey(s.offsets)));
  assert.equal(geos.size, 28);
  assert.equal(geos.has(PLUS_GEO), true, 'plus geometry present');
  // standard27 is exactly standard28 minus the plus, same order.
  assert.deepEqual(cat.filter((s) => s.id !== 'plus').map((s) => s.id), shapesForRule('v1', 'standard27').map((s) => s.id));
});

test('createGame classic/daily default to standard27 and stamp the catalog', () => {
  const classic = createGame('classic', { seedKey: 'c' });
  const daily = createGame('daily', { challengeDate: '2027-02-01' });
  assert.equal(classic.catalogVersion, 'standard27');
  assert.equal(daily.catalogVersion, 'standard27');
});

test('standard27: all 27 geometries appear on opening deals (fixed seeds, deterministic)', () => {
  const expected = new Set(shapesForRule('v1', 'standard27').map((s) => geoKey(s.offsets)));
  for (const [mode, ruleVersion] of STANDARD_DEALERS) {
    const config = ruleVersion === 'v2' ? { VITE_POOL_WINNER: 'v2' } : {};
    const options = optionsFor(mode, '2027-02-01', 'test-browser', config, {});
    assert.equal(options.catalogVersion, 'standard27');
    assert.equal(options.ruleVersion, ruleVersion);
    const geos = new Set();
    for (let n = 0; n < 1024; n += 1) {
      const { tray } = createGame(mode, { ...options, seedKey: `no-plus-${n}` });
      for (const piece of tray) geos.add(geoKey(piece.shape.offsets));
    }
    assert.deepEqual(geos, expected, `${mode}/${ruleVersion} opens with exactly the new catalog`);
  }
});

test('standard27: refills alone (excluding initial deals) reach all 27 — v1 classic, v2 classic, daily', () => {
  // A broken refill can hide behind the opening deal, so this never counts the
  // initial tray. Fixture: an empty board with one last piece; placing it empties
  // the tray and triggers a refill on an open board where every shape is legal.
  // Varying the score reseeds each refill (the engine mixes score into the RNG).
  const expected = new Set(shapesForRule('v1', 'standard27').map((s) => geoKey(s.offsets)));
  for (const [mode, ruleVersion] of STANDARD_DEALERS) {
    const base = createGame(mode, { ruleVersion, seedKey: `refill-${mode}-${ruleVersion}` });
    const lastPiece = dot();
    const geos = new Set();
    for (let score = 0; score < 6000; score += 7) {
      const next = placeTurn({ ...base, board: emptyBoard(), tray: [lastPiece], score }, lastPiece, 4, 4);
      assert.equal(next.linesCleared, 0, 'fixture placement must not clear lines');
      for (const p of next.game.tray) geos.add(geoKey(p.shape.offsets));
    }
    assert.deepEqual(geos, expected, `${mode}/${ruleVersion} refills with exactly the new catalog`);
  }
});

test('(legacy) a pre-standard28 saved daily retries on the legacy catalog', () => {
  const date = '2027-01-02';
  const calendar = { [date]: `${date}/3` };
  // Persisted prior attempt with no catalogVersion => legacy; retry must pin legacy.
  const prior = { challengeDate: date, seedKey: calendar[date], ruleVersion: 'v1', dailyGoal: true };
  const retry = retryOptionsFor(prior, date, 'browser-legacy', {}, calendar);
  assert.equal(retry.catalogVersion, 'legacy', 'retry pins the legacy catalog explicitly');
  const replay = createGame('daily', retry);
  const original = createGame('daily', {
    challengeDate: date, seedKey: calendar[date], ruleVersion: 'v1', catalogVersion: 'legacy', dailyGoal: true,
  });
  assert.deepEqual(replay.tray.map((p) => p.shape.id), original.tray.map((p) => p.shape.id), 'same board/deal replays unchanged');
});

test('a started standard28 daily retries on standard28, replaying its original deal', () => {
  const date = '2027-01-03';
  const calendar = { [date]: `${date}/5` };
  const prior = { challengeDate: date, seedKey: calendar[date], ruleVersion: 'v1', catalogVersion: 'standard28', dailyGoal: true };
  const retry = retryOptionsFor(prior, date, 'browser-28', {}, calendar);
  assert.equal(retry.catalogVersion, 'standard28', 'retry pins the prior standard28 catalog');
  const replay = createGame('daily', retry);
  const original = createGame('daily', {
    challengeDate: date, seedKey: calendar[date], ruleVersion: 'v1', catalogVersion: 'standard28', dailyGoal: true,
  });
  assert.deepEqual(replay.tray.map((p) => p.shape.id), original.tray.map((p) => p.shape.id), 'same board/deal replays unchanged');
});

test('(legacy) a saved v2 game with no catalogVersion refills from the 17-shape pool', () => {
  const legacy17 = new Set(shapesForRule('v2', 'legacy').map((s) => geoKey(s.offsets)));
  // Simulate an old save: a v2 game object that predates the catalog field.
  const saved = createGame('classic', { ruleVersion: 'v2', catalogVersion: 'legacy', seedKey: 'old-save' });
  delete saved.catalogVersion;
  const dealt = new Set();
  collectDealt(saved, 40, dealt);
  for (const geo of dealt) assert.ok(legacy17.has(geo), 'refills stay within the legacy v2 pool');
});

test('standard27 leaves scoring and retention flags unchanged', () => {
  // scoreTurn is pure and catalog-independent.
  assert.equal(scoreTurn(4, 2, 3), 4 * 10 + 2 * 100 + 1 * 50 + 2 * 25);
  const g = createGame('classic', { seedKey: 'flags' });
  assert.deepEqual(
    { score: g.score, combo: g.combo, moves: g.moves, lines: g.lines, goalReached: g.goalReached, over: g.over, leaderboardSubmitted: g.leaderboardSubmitted },
    { score: 0, combo: 0, moves: 0, lines: 0, goalReached: false, over: false, leaderboardSubmitted: false },
  );
});

test('classic v2 never deals a bar and its transpose in one tray — standard27/28 + legacy, initial deal + refills', () => {
  const seeds = ['28-review-91', ...Array.from({ length: 40 }, (_, n) => `v2-tray-${n}`)];
  for (const catalogVersion of ['standard27', 'standard28', 'legacy']) {
    for (const seedKey of seeds) {
      const game = createGame('classic', { ruleVersion: 'v2', catalogVersion, seedKey });
      for (const tray of playTrays(game, 40)) {
        const geos = new Set(tray.map((p) => geoKey(p.shape.offsets)));
        assert.equal(new Set(tray.map((p) => p.shape.id)).size, tray.length, 'tray pieces are distinct shapes');
        for (const { len, h, v } of BAR_DIRECTIONS) {
          assert.equal(geos.has(h) && geos.has(v), false, `${catalogVersion}/${seedKey}: both directions of bar ${len} in one tray`);
        }
      }
    }
  }
});
