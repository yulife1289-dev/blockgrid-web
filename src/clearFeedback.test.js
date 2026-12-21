import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD_SIZE, EMPTY, createGame, placeTurn, scoreTurn } from './gameLogic.js';

const emptyBoard = () => Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => EMPTY);
const fill = (board, row, col) => { board[row * BOARD_SIZE + col] = 0; };
const makeGame = (board, tray) => ({ mode: 'classic', board, tray, score: 0, combo: 0, moves: 0, lines: 0, over: false });

const dot = (color = 'coral') => ({ id: 'dot-' + color, shape: { offsets: [[0, 0]] }, color });
const vertical = (n, color = 'coral') => ({
  id: `v${n}-${color}`,
  shape: { offsets: Array.from({ length: n }, (_, i) => [i, 0]) },
  color,
});

test('clears two crossed lines (row and column) in one placement', () => {
  const board = emptyBoard();
  for (let c = 1; c < BOARD_SIZE; c += 1) fill(board, 0, c); // row 0 except (0,0)
  for (let r = 1; r < BOARD_SIZE; r += 1) fill(board, r, 0); // col 0 except (0,0)
  fill(board, 4, 4); // stray so the board is not empty afterwards
  const piece = dot('forest');
  const res = placeTurn(makeGame(board, [piece]), piece, 0, 0);
  assert.equal(res.linesCleared, 2);
  assert.deepEqual(res.feedback.rows, [0]);
  assert.deepEqual(res.feedback.columns, [0]);
  assert.equal(res.feedback.cells.length, 15);
  assert.deepEqual(res.feedback.cells.filter(cell => cell.row === 0 && cell.col === 0), [
    { row: 0, col: 0, color: 'forest' },
  ]);
  assert.equal(res.feedback.lines, 2);
  assert.equal(res.feedback.perfect, false);
});

test('clears two parallel rows in one placement', () => {
  const board = emptyBoard();
  for (let c = 0; c < BOARD_SIZE - 1; c += 1) { fill(board, 0, c); fill(board, 1, c); }
  const piece = vertical(2, 'mustard');
  const res = placeTurn(makeGame(board, [piece]), piece, 0, BOARD_SIZE - 1);
  assert.equal(res.linesCleared, 2);
  assert.deepEqual(res.feedback.rows, [0, 1]);
  assert.deepEqual(res.feedback.columns, []);
});

test('clears three lines in one placement', () => {
  const board = emptyBoard();
  for (let r = 0; r < 3; r += 1) for (let c = 0; c < BOARD_SIZE - 1; c += 1) fill(board, r, c);
  const piece = vertical(3, 'sky');
  const res = placeTurn(makeGame(board, [piece]), piece, 0, BOARD_SIZE - 1);
  assert.equal(res.feedback.lines, 3);
  assert.deepEqual(res.feedback.rows, [0, 1, 2]);
});

test('perfect is true only when the post-clear board is empty', () => {
  const board = emptyBoard();
  for (let c = 0; c < BOARD_SIZE - 1; c += 1) fill(board, 0, c);
  const piece = dot('coral');
  const res = placeTurn(makeGame(board, [piece]), piece, 0, BOARD_SIZE - 1);
  assert.equal(res.feedback.lines, 1);
  assert.equal(res.feedback.perfect, true);
});

test('perfect is false when stray cells remain (false-empty)', () => {
  const board = emptyBoard();
  for (let c = 0; c < BOARD_SIZE - 1; c += 1) fill(board, 0, c);
  fill(board, 5, 5); // stray cell untouched by the clear
  const piece = dot('coral');
  const res = placeTurn(makeGame(board, [piece]), piece, 0, BOARD_SIZE - 1);
  assert.equal(res.feedback.lines, 1);
  assert.equal(res.feedback.perfect, false);
});

test('reports placed cell colors and the intersection cell', () => {
  const board = emptyBoard();
  for (let c = 0; c < BOARD_SIZE - 1; c += 1) { fill(board, 0, c); fill(board, 1, c); }
  const piece = vertical(2, 'mustard');
  const res = placeTurn(makeGame(board, [piece]), piece, 0, BOARD_SIZE - 1);
  // Colors are the palette string captured after placement, before clearing.
  assert.equal(res.feedback.cells.length, 16);
  assert.equal(res.feedback.cells.filter(cell => cell.color === 'coral').length, 14);
  assert.deepEqual(res.feedback.cells.filter(cell => cell.color === 'mustard'), [
    { row: 0, col: BOARD_SIZE - 1, color: 'mustard' },
    { row: 1, col: BOARD_SIZE - 1, color: 'mustard' },
  ]);
});

test('points match the score formula and combo accumulates across clears', () => {
  const board = emptyBoard();
  for (let c = 0; c < BOARD_SIZE - 1; c += 1) { fill(board, 0, c); fill(board, 1, c); }
  const first = dot('coral');
  const second = dot('sky');
  const r1 = placeTurn(makeGame(board, [first, second]), first, 0, BOARD_SIZE - 1);
  assert.equal(r1.feedback.combo, 1);
  assert.equal(r1.feedback.points, scoreTurn(1, 1, 1));
  const r2 = placeTurn(r1.game, second, 1, BOARD_SIZE - 1);
  assert.equal(r2.feedback.combo, 2);
  assert.equal(r2.feedback.points, scoreTurn(1, 1, 2));
});

test('legacy inputs: non-clear placement returns feedback null and preserves fields', () => {
  const piece = dot('coral');
  const res = placeTurn(makeGame(emptyBoard(), [piece]), piece, 3, 3);
  assert.equal(res.feedback, null);
  assert.equal(res.linesCleared, 0);
  assert.ok(res.cleared instanceof Set);
  assert.ok(res.game);
});

test('createGame stores Boolean(options.effectsEnabled)', () => {
  assert.equal(createGame('classic').effectsEnabled, false);
  assert.equal(createGame('classic', { effectsEnabled: true }).effectsEnabled, true);
  assert.equal(createGame('classic', { effectsEnabled: 0 }).effectsEnabled, false);
});
