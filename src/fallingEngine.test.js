import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_WIDTH,
  BOARD_HEIGHT,
  FALLING_SHAPES,
  newFallingGame,
  stepFallingGame,
  fallingOffsets,
  gravityInterval,
  ghostRow,
  isFallingGame,
} from './fallingEngine.js';

const CELLS = BOARD_WIDTH * BOARD_HEIGHT;
const idx = (row, col) => row * BOARD_WIDTH + col;
const emptyBoard = () => new Array(CELLS).fill(null);
const clone = (g) => JSON.parse(JSON.stringify(g));

// --- catalog & offsets ----------------------------------------------------
test('publishes exactly the eight documented shapes at orientation zero', () => {
  assert.deepEqual(Object.keys(FALLING_SHAPES).sort(),
    ['J', 'L', 'T', 'corner', 'line2', 'line3', 'line4', 'square2']);
  assert.deepEqual(FALLING_SHAPES.line2, [[0, 0], [0, 1]]);
  assert.deepEqual(FALLING_SHAPES.L, [[0, 0], [1, 0], [2, 0], [2, 1]]);
  assert.deepEqual(FALLING_SHAPES.J, [[0, 1], [1, 1], [2, 0], [2, 1]]);
  assert.deepEqual(FALLING_SHAPES.T, [[0, 0], [0, 1], [0, 2], [1, 1]]);
});

test('fallingOffsets rotates clockwise, normalized, and wraps every four turns', () => {
  assert.deepEqual(fallingOffsets('line4', 0), [[0, 0], [0, 1], [0, 2], [0, 3]]);
  assert.deepEqual(fallingOffsets('line4', 1), [[0, 0], [1, 0], [2, 0], [3, 0]]);
  assert.deepEqual(fallingOffsets('square2', 1), [[0, 0], [0, 1], [1, 0], [1, 1]]);
  assert.deepEqual(fallingOffsets('T', 4), fallingOffsets('T', 0));
  assert.deepEqual(fallingOffsets('T', -1), fallingOffsets('T', 3));
});

// --- spawn ----------------------------------------------------------------
test('spawns at orientation zero, centered by integer floor, row zero', () => {
  const game = newFallingGame(1);
  assert.equal(game.piece.rotation, 0);
  assert.equal(game.piece.row, 0);
  const width = Math.max(...fallingOffsets(game.piece.shapeId, 0).map(([, c]) => c)) + 1;
  assert.equal(game.piece.col, Math.floor((BOARD_WIDTH - width) / 2));
  assert.equal(game.board.length, CELLS);
  assert.equal(game.board.every((c) => c === null), true);
  assert.equal(game.next.length, 2);
});

// --- bag coverage & boundary ---------------------------------------------
test('every bag is a full permutation with no duplicate across any boundary', () => {
  let game = newFallingGame(12345);
  const sequence = [];
  for (let i = 0; i < 48 && game.status === 'playing'; i += 1) {
    sequence.push(game.piece.shapeId);
    game = stepFallingGame(game, { type: 'hardDrop' });
    // Keep the board clear so draws continue without a top-out; this only
    // exercises the draw order, which is independent of the board.
    game = { ...game, board: emptyBoard() };
  }
  assert.ok(sequence.length >= 40);

  const ids = Object.keys(FALLING_SHAPES);
  for (let start = 0; start + ids.length <= sequence.length; start += ids.length) {
    const chunk = sequence.slice(start, start + ids.length);
    assert.deepEqual([...chunk].sort(), [...ids].sort(), `bag at ${start} is a permutation`);
  }
  for (let i = 1; i < sequence.length; i += 1) {
    assert.notEqual(sequence[i], sequence[i - 1], `no repeat at index ${i}`);
  }
});

// --- rotation kicks -------------------------------------------------------
test('rotation kicks left when the in-place column is blocked', () => {
  const board = emptyBoard();
  board[idx(7, 4)] = 'line2'; // blocks the kick-0 target only
  let game = { ...newFallingGame(1), board, piece: { shapeId: 'T', rotation: 0, row: 5, col: 3 } };
  game = stepFallingGame(game, { type: 'rotate' });
  assert.equal(game.piece.rotation, 1);
  assert.equal(game.piece.col, 2); // kicked by -1
});

test('rotation is a no-op when every kick column is blocked', () => {
  const free = new Set([idx(0, 0), idx(0, 1), idx(0, 2), idx(1, 1)]);
  const board = Array.from({ length: CELLS }, (_, i) => (free.has(i) ? null : 'square2'));
  const piece = { shapeId: 'T', rotation: 0, row: 0, col: 0 };
  const game = { ...newFallingGame(1), board, piece };
  const rotated = stepFallingGame(game, { type: 'rotate' });
  assert.deepEqual(rotated.piece, piece);
});

// --- movement legality ----------------------------------------------------
test('lateral movement only applies when the target is legal', () => {
  let game = { ...newFallingGame(1), piece: { shapeId: 'line2', rotation: 0, row: 0, col: 0 } };
  game = stepFallingGame(game, { type: 'left' });
  assert.equal(game.piece.col, 0); // wall blocks
  game = stepFallingGame(game, { type: 'right' });
  assert.equal(game.piece.col, 1);
});

// --- gravity --------------------------------------------------------------
test('gravity drops one cell per accumulated interval', () => {
  const game = { ...newFallingGame(1), piece: { shapeId: 'line2', rotation: 0, row: 0, col: 0 } };
  assert.equal(gravityInterval(0), 1100);

  const held = stepFallingGame(game, { type: 'tick', elapsedMs: 500 });
  assert.equal(held.piece, game.piece); // a clock-only tick need not repaint the board
  assert.equal(held.gravityMs, 500);

  const dropped = stepFallingGame(game, { type: 'tick', elapsedMs: 1100 });
  assert.equal(dropped.piece.row, 1);
  assert.equal(dropped.gravityMs, 0);

  const twice = stepFallingGame(game, { type: 'tick', elapsedMs: 2200 });
  assert.equal(twice.piece.row, 2);
  assert.equal(twice.gravityMs, 0);
});

test('the portion of a gravity tick after landing counts toward the lock delay', () => {
  const game = { ...newFallingGame(1), piece: { shapeId: 'line2', rotation: 0, row: 14, col: 0 }, gravityMs: 1090 };
  const landed = stepFallingGame(game, { type: 'tick', elapsedMs: 30 });
  assert.equal(landed.piece.row, 15);
  assert.equal(landed.groundedMs, 20);
  assert.equal(stepFallingGame(landed, { type: 'tick', elapsedMs: 630 }).lockCount, 1);
});

test('gravity interval accelerates with cleared lines', () => {
  assert.equal(gravityInterval(0), 1100);
  assert.equal(gravityInterval(5), 990);
  assert.equal(gravityInterval(40), 220); // clamped floor
});

// --- grounded lock delay --------------------------------------------------
test('locks after 650ms cumulative grounded time; lateral and rotate never reset it', () => {
  const resting = BOARD_HEIGHT - 1;
  const base = {
    ...newFallingGame(1),
    piece: { shapeId: 'line2', rotation: 0, row: resting, col: 3 },
    groundedMs: 0,
  };

  let game = stepFallingGame(base, { type: 'tick', elapsedMs: 300 });
  assert.equal(game.groundedMs, 300);
  assert.equal(game.lockCount, 0);

  game = stepFallingGame(game, { type: 'left' });
  assert.equal(game.groundedMs, 300); // lateral preserved the counter
  game = stepFallingGame(game, { type: 'rotate' });
  assert.equal(game.groundedMs, 300); // rotation preserved the counter

  game = stepFallingGame(game, { type: 'tick', elapsedMs: 300 });
  assert.equal(game.groundedMs, 600);
  assert.equal(game.lockCount, 0);

  game = stepFallingGame(game, { type: 'tick', elapsedMs: 50 });
  assert.equal(game.lockCount, 1); // 650 reached -> lock
  assert.equal(game.groundedMs, 0); // reset for the new piece
});

// --- hard & soft drop -----------------------------------------------------
test('hard drop locks exactly once and soft drop steps a single legal row', () => {
  const soft = { ...newFallingGame(1), piece: { shapeId: 'line2', rotation: 0, row: 0, col: 0 } };
  const afterSoft = stepFallingGame(soft, { type: 'softDrop' });
  assert.equal(afterSoft.piece.row, 1);
  assert.equal(afterSoft.lockCount, 0);

  const before = newFallingGame(1).lockCount;
  const dropped = stepFallingGame(newFallingGame(1), { type: 'hardDrop' });
  assert.equal(dropped.lockCount, before + 1);
});

test('ghostRow reports the resting row for the live piece', () => {
  const game = { ...newFallingGame(1), piece: { shapeId: 'line2', rotation: 0, row: 0, col: 0 } };
  assert.equal(ghostRow(game), BOARD_HEIGHT - 1);
});

// --- scoring / clearing / compaction --------------------------------------
test('single full row clears, scores a perfect-clear bonus, and empties the board', () => {
  const board = emptyBoard();
  for (let c = 0; c < 6; c += 1) board[idx(15, c)] = 'line4';
  const game = {
    ...newFallingGame(1),
    board,
    score: 0,
    piece: { shapeId: 'line2', rotation: 0, row: 15, col: 6 },
  };
  const locked = stepFallingGame(game, { type: 'hardDrop' });

  assert.equal(locked.lines, 1);
  assert.equal(locked.maxClear, 1);
  assert.equal(locked.score, 5 + 100 + 400);
  assert.equal(locked.board.every((c) => c === null), true);
  assert.equal(locked.lastLock.lines, 1);
  assert.equal(locked.lastLock.perfect, true);
  assert.deepEqual(locked.lastLock.rows, [15]);
  assert.deepEqual(
    locked.lastLock.cells.map((cell) => [cell.row, cell.col]),
    Array.from({ length: BOARD_WIDTH }, (_, col) => [15, col]),
  );
});

test('double clear scores without the perfect bonus and compacts the survivors down', () => {
  const board = emptyBoard();
  for (let c = 0; c < 6; c += 1) {
    board[idx(14, c)] = 'line4';
    board[idx(15, c)] = 'line4';
  }
  board[idx(0, 0)] = 'corner'; // survivor keeps the board from being perfect
  const game = {
    ...newFallingGame(1),
    board,
    score: 0,
    piece: { shapeId: 'square2', rotation: 0, row: 14, col: 6 },
  };
  const locked = stepFallingGame(game, { type: 'hardDrop' });

  assert.equal(locked.lines, 2);
  assert.equal(locked.maxClear, 2);
  assert.equal(locked.score, 5 + 260);
  assert.equal(locked.lastLock.perfect, false);
  // Two rows removed below the survivor pushes it from row 0 to row 2.
  assert.equal(locked.board[idx(0, 0)], null);
  assert.equal(locked.board[idx(2, 0)], 'corner');
});

test('triple clear scores the three-row bonus', () => {
  // Rows 13-15 are each missing exactly the cells an L piece fills at col 0.
  const board = emptyBoard();
  for (let c = 1; c < 8; c += 1) { board[idx(13, c)] = 'line4'; board[idx(14, c)] = 'line4'; }
  for (let c = 2; c < 8; c += 1) board[idx(15, c)] = 'line4';
  board[idx(0, 0)] = 'corner'; // survivor keeps the clear from being perfect
  const game = {
    ...newFallingGame(1),
    board,
    score: 0,
    piece: { shapeId: 'L', rotation: 0, row: 13, col: 0 },
  };
  const locked = stepFallingGame(game, { type: 'hardDrop' });
  assert.equal(locked.lines, 3);
  assert.equal(locked.maxClear, 3);
  assert.equal(locked.score, 5 + 480);
});

test('a four-cell vertical bar clears four rows and earns a full-clear bonus', () => {
  const board = emptyBoard();
  for (let row = 12; row < BOARD_HEIGHT; row += 1) {
    board.fill('line2', idx(row, 1), idx(row, 1) + BOARD_WIDTH - 1);
  }
  const game = { ...newFallingGame(1), board, piece: { shapeId: 'line4', rotation: 0, row: 0, col: 0 } };
  const rotated = stepFallingGame(game, { type: 'rotate' });
  const result = stepFallingGame(rotated, { type: 'hardDrop' });
  assert.equal(result.score, 1165);
  assert.equal(result.lines, 4);
  assert.equal(result.maxClear, 4);
  assert.deepEqual(result.lastLock.rows, [12, 13, 14, 15]);
  assert.equal(result.lastLock.perfect, true);
});

test('plain lock with no clear still scores the base and advances level with lines', () => {
  const game = { ...newFallingGame(1), score: 0, piece: { shapeId: 'line2', rotation: 0, row: 0, col: 0 } };
  const locked = stepFallingGame(game, { type: 'hardDrop' });
  assert.equal(locked.score, 5);
  assert.equal(locked.lines, 0);
  assert.equal(locked.level, 1);
});

// --- top-out --------------------------------------------------------------
test('tops out when the next spawn collides after compaction', () => {
  const first = newFallingGame(99);
  const nextId = first.next[0];
  const offsets = fallingOffsets(nextId, 0);
  const width = Math.max(...offsets.map(([, c]) => c)) + 1;
  const col = Math.floor((BOARD_WIDTH - width) / 2);
  const board = emptyBoard();
  for (const [dr, dc] of offsets) board[idx(dr, col + dc)] = nextId; // fill spawn cells
  const game = { ...first, board };

  const over = stepFallingGame(game, { type: 'hardDrop' });
  assert.equal(over.status, 'over');
  assert.equal(over.piece, null);
  assert.equal(over.lockCount, 1);
});

// --- pause / resume -------------------------------------------------------
test('pause and resume gate clocks with no catch-up', () => {
  const playing = { ...newFallingGame(1), piece: { shapeId: 'line2', rotation: 0, row: 0, col: 0 }, gravityMs: 200 };
  const paused = stepFallingGame(playing, { type: 'pause' });
  assert.equal(paused.status, 'paused');

  const tickWhilePaused = stepFallingGame(paused, { type: 'tick', elapsedMs: 5000 });
  assert.deepEqual(tickWhilePaused, paused); // no clock pushed

  const resumed = stepFallingGame(paused, { type: 'resume' });
  assert.equal(resumed.status, 'playing');
  assert.equal(resumed.gravityMs, 200); // no catch-up
});

test('ignores tick with non-positive or non-finite elapsed', () => {
  const game = { ...newFallingGame(1), piece: { shapeId: 'line2', rotation: 0, row: 0, col: 0 } };
  assert.deepEqual(stepFallingGame(game, { type: 'tick', elapsedMs: 0 }), game);
  assert.deepEqual(stepFallingGame(game, { type: 'tick', elapsedMs: -10 }), game);
  assert.deepEqual(stepFallingGame(game, { type: 'tick', elapsedMs: Infinity }), game);
});

// --- determinism & immutability -------------------------------------------
test('same seed reproduces identical state through identical actions', () => {
  const actions = [
    { type: 'right' }, { type: 'rotate' }, { type: 'tick', elapsedMs: 700 },
    { type: 'left' }, { type: 'hardDrop' }, { type: 'tick', elapsedMs: 300 },
  ];
  const run = (seed) => actions.reduce((g, a) => stepFallingGame(g, a), newFallingGame(seed));
  assert.deepEqual(run(2024), run(2024));
  // Different seeds advance the PRNG differently even when a bag coincides.
  assert.notEqual(newFallingGame(1).rng, newFallingGame(777).rng);
});

test('steps never mutate the input game', () => {
  const game = newFallingGame(555);
  const snapshot = clone(game);
  stepFallingGame(game, { type: 'right' });
  stepFallingGame(game, { type: 'rotate' });
  stepFallingGame(game, { type: 'tick', elapsedMs: 900 });
  stepFallingGame(game, { type: 'hardDrop' });
  assert.deepEqual(game, snapshot);
});

// --- snapshot validation --------------------------------------------------
test('isFallingGame accepts intact state, including a hydrated null lastLock', () => {
  assert.equal(isFallingGame(newFallingGame(1)), true);
  assert.equal(isFallingGame({ ...newFallingGame(1), lastLock: null }), true);
  const over = { ...newFallingGame(1), status: 'over', piece: null };
  assert.equal(isFallingGame(over), true);
});

test('isFallingGame rejects corrupt board, piece, bag, score, line and timer fields', () => {
  const good = newFallingGame(1);
  assert.equal(isFallingGame(null), false);
  assert.equal(isFallingGame({ ...good, board: good.board.slice(1) }), false);
  assert.equal(isFallingGame({ ...good, board: good.board.map((_, i) => (i === 0 ? 'nope' : null)) }), false);
  assert.equal(isFallingGame({ ...good, board: emptyBoard().fill('line2', idx(15, 0)) }), false);
  assert.equal(isFallingGame({ ...good, piece: null }), false); // null piece while playing
  assert.equal(isFallingGame({ ...good, piece: { shapeId: 'xx', rotation: 0, row: 0, col: 0 } }), false);
  assert.equal(isFallingGame({ ...good, piece: { ...good.piece, rotation: 9 } }), false);
  assert.equal(isFallingGame({ ...good, next: [good.next[0]] }), false);
  assert.equal(isFallingGame({ ...good, bag: ['bogus'] }), false);
  assert.equal(isFallingGame({ ...good, bag: ['line2', 'line2'] }), false);
  assert.equal(isFallingGame({ ...good, rng: -1 }), false);
  assert.equal(isFallingGame({ ...good, score: -5 }), false);
  assert.equal(isFallingGame({ ...good, lines: 1.5 }), false);
  assert.equal(isFallingGame({ ...good, level: 2 }), false);
  assert.equal(isFallingGame({ ...good, groundedMs: 650 }), false);
  assert.equal(isFallingGame({ ...good, gravityMs: NaN }), false);
  assert.equal(isFallingGame({ ...good, status: 'frozen' }), false);
});
