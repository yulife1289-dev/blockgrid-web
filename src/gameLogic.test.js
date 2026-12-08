import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_SIZE, EMPTY, SHAPES, canPlace, createGame, placeTurn, scoreTurn, nearestCell, isDragGesture, DRAG_THRESHOLD } from './gameLogic.js';
import { isValidPlayerName, normalizePlayerName } from './leaderboard.js';

test('creates an 8x8 board and three placeable pieces', () => {
  const game = createGame('daily');
  assert.equal(game.board.length, BOARD_SIZE * BOARD_SIZE);
  assert.equal(game.board.every((cell) => cell === EMPTY), true);
  assert.equal(game.tray.length, 3);
  assert.equal(game.tray.every((piece) => canPlace(game.board, piece, 0, 0)), true);
});

test('uses the source score formula for placement and combo bonuses', () => {
  assert.equal(scoreTurn(4, 0, 0), 40);
  assert.equal(scoreTurn(4, 1, 1), 140);
  assert.equal(scoreTurn(4, 2, 2), 315);
});

test('placing a piece changes only the intended cells and removes it from the tray', () => {
  const game = createGame('daily');
  const piece = { id: 'test-dot', shape: SHAPES[0], color: 'coral' };
  const next = placeTurn({ ...game, tray: [piece] }, piece, 2, 3);
  assert.ok(next);
  assert.equal(next.game.board[2 * BOARD_SIZE + 3], 0);
  assert.equal(next.game.board.filter((cell) => cell !== EMPTY).length, 1);
  assert.equal(next.game.score, 10);
  assert.equal(next.game.tray.length, 3);
});

test('rejects overlap and out-of-bounds placements', () => {
  const game = createGame('daily');
  const piece = { id: 'test-line', shape: SHAPES.find((shape) => shape.id === 'line3'), color: 'sky' };
  const occupied = [...game.board];
  occupied[0] = 0;
  assert.equal(canPlace(occupied, piece, 0, 0), false);
  assert.equal(canPlace(game.board, piece, 0, 6), false);
});

test('normalizes and validates leaderboard player names', () => {
  assert.equal(normalizePlayerName('  小明   玩家  '), '小明 玩家');
  assert.equal(normalizePlayerName('x'.repeat(30)).length, 20);
  assert.equal(isValidPlayerName('   '), false);
  assert.equal(isValidPlayerName('方塊玩家'), true);
});

test('nearestCell snaps pointer coordinates to the closest grid cell', () => {
  const rect = { left: 0, top: 0, width: 800, height: 800 }; // 8 bands of 100px
  assert.deepEqual(nearestCell({ x: 50, y: 50 }, rect), [0, 0]);
  assert.deepEqual(nearestCell({ x: 250, y: 150 }, rect), [1, 2]);
  assert.deepEqual(nearestCell({ x: 799, y: 799 }, rect), [7, 7]);
});

test('nearestCell resolves gap coordinates to a neighbouring cell', () => {
  const rect = { left: 0, top: 0, width: 800, height: 800 };
  // A point sitting in the gutter between col 2 and col 3 still lands on a cell.
  assert.deepEqual(nearestCell({ x: 299, y: 10 }, rect), [0, 2]);
  assert.deepEqual(nearestCell({ x: 301, y: 10 }, rect), [0, 3]);
});

test('nearestCell uses CSS gap geometry when choosing the closest cell', () => {
  const rect = { left: 0, top: 0, width: 800, height: 800 };
  const gap = 12;
  const cell = (800 - gap * 7) / 8;
  const gapStart = cell * 3 + gap * 2;
  assert.deepEqual(nearestCell({ x: gapStart + 1, y: 50 }, rect, { gap }), [0, 2]);
  assert.deepEqual(nearestCell({ x: gapStart + gap - 1, y: 50 }, rect, { gap }), [0, 3]);
});

test('nearestCell returns null outside the board but clamps while dragging', () => {
  const rect = { left: 100, top: 100, width: 800, height: 800 };
  assert.equal(nearestCell({ x: 50, y: 50 }, rect), null);
  assert.equal(nearestCell({ x: 2000, y: 2000 }, rect), null);
  assert.deepEqual(nearestCell({ x: 50, y: 50 }, rect, { clamp: true }), [0, 0]);
  assert.deepEqual(nearestCell({ x: 2000, y: 2000 }, rect, { clamp: true }), [7, 7]);
});

test('nearestCell guards against a zero-sized board rect', () => {
  assert.equal(nearestCell({ x: 5, y: 5 }, { left: 0, top: 0, width: 0, height: 0 }), null);
  assert.equal(nearestCell(null, { left: 0, top: 0, width: 800, height: 800 }), null);
});

test('isDragGesture distinguishes a tap from a drag at the movement threshold', () => {
  const start = { x: 100, y: 100 };
  assert.equal(isDragGesture(start, { x: 103, y: 102 }), false); // ~3.6px tap
  assert.equal(isDragGesture(start, { x: 100 + DRAG_THRESHOLD, y: 100 }), true);
  assert.equal(isDragGesture(start, { x: 120, y: 120 }), true);
});

test('assigns a stable game id and leaderboard submission state', () => {
  const game = createGame('classic');
  assert.equal(typeof game.gameId, 'string');
  assert.equal(game.gameId.length > 0, true);
  assert.equal(game.leaderboardSubmitted, false);
});
