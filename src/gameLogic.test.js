import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_SIZE, EMPTY, SHAPES, canPlace, createGame, placeTurn, scoreTurn } from './gameLogic.js';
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

test('assigns a stable game id and leaderboard submission state', () => {
  const game = createGame('classic');
  assert.equal(typeof game.gameId, 'string');
  assert.equal(game.gameId.length > 0, true);
  assert.equal(game.leaderboardSubmitted, false);
});
