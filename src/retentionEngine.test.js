import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_SIZE,
  EMPTY,
  SHAPES,
  canPlace,
  createGame,
  placeTurn,
  solveRack,
  createPracticeGame,
  shapesForRule,
} from './gameLogic.js';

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

test('shapesForRule: v2 adds short lines/verticals, v1 keeps the original set', () => {
  const v1 = shapesForRule('v1').map((s) => s.id);
  const v2 = shapesForRule('v2').map((s) => s.id);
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

test('v2 deal yields 3 distinct pieces and never two directions of one group', () => {
  const groups = [
    ['line2', 'vertical2'], ['line3', 'vertical3'],
    ['line4', 'vertical4'], ['line5', 'vertical5'],
  ];
  for (let n = 0; n < 60; n += 1) {
    const { tray } = createGame('classic', { ruleVersion: 'v2', seedKey: `g-${n}` });
    assert.equal(tray.length, 3);
    const ids = tray.map((p) => p.id);
    assert.equal(new Set(ids).size, 3);
    const shapeIds = tray.map((p) => p.shape.id);
    for (const [a, b] of groups) {
      assert.equal(shapeIds.includes(a) && shapeIds.includes(b), false, `group ${a}/${b} dealt twice`);
    }
  }
});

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

test('v2 pool exposes all 8 bar geometries (17 shapes) and deals each of them', () => {
  const shapes = shapesForRule('v2');
  const byId = new Map(shapes.map(shape => [shape.id, shape.offsets]));
  assert.equal(shapes.length, 17);
  assert.equal(byId.size, shapes.length);
  const dealt = new Set();
  for (let n = 0; n < 200; n += 1) {
    createGame('classic', { ruleVersion: 'v2', seedKey: `bar-${n}` }).tray.forEach((p) => dealt.add(p.shape.id));
  }
  for (const length of [2, 3, 4, 5]) {
    const steps = Array.from({ length }, (_, index) => index);
    assert.deepEqual(byId.get(`line${length}`), steps.map(index => [0, index]));
    assert.deepEqual(byId.get(`vertical${length}`), steps.map(index => [index, 0]));
    assert.ok(dealt.has(`line${length}`) && dealt.has(`vertical${length}`));
  }
});

test('v2 rack refill deals long bars in the only direction that fits', () => {
  for (const vertical of [false, true]) {
    // Diagonal gaps prevent completed lines. A single empty edge fits long bars.
    const board = emptyBoard().map((_, index) => {
      const row = Math.floor(index / BOARD_SIZE), col = index % BOARD_SIZE;
      return (row === col || (vertical ? col === 0 : row === 0)) ? EMPTY : 0;
    });
    const [row, col] = vertical ? [1, 5] : [5, 1];
    board[row * BOARD_SIZE + col] = EMPTY;
    const lastPiece = dot();
    const game = { ...createGame('classic', { ruleVersion: 'v2' }), board, tray: [lastPiece] };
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
