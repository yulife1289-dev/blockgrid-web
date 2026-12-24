// BlockGrid "Falling Blocks" mode — a self-contained, seeded, immutable engine.
// No dependency on the classic dealer: its own 8-piece catalog, bag, and PRNG.
// Game snapshots are immutable; blocked actions return the previous snapshot.

export const BOARD_WIDTH = 8;
export const BOARD_HEIGHT = 16;
const CELL_COUNT = BOARD_WIDTH * BOARD_HEIGHT;

// Orientation-zero offsets, normalized so min row and min col are 0.
export const FALLING_SHAPES = {
  line2: [[0, 0], [0, 1]],
  line3: [[0, 0], [0, 1], [0, 2]],
  corner: [[0, 0], [0, 1], [1, 0]],
  square2: [[0, 0], [0, 1], [1, 0], [1, 1]],
  line4: [[0, 0], [0, 1], [0, 2], [0, 3]],
  L: [[0, 0], [1, 0], [2, 0], [2, 1]],
  J: [[0, 1], [1, 1], [2, 0], [2, 1]],
  T: [[0, 0], [0, 1], [0, 2], [1, 1]],
};

const SHAPE_IDS = Object.keys(FALLING_SHAPES);
const SHAPE_ID_SET = new Set(SHAPE_IDS);
const STATUSES = new Set(['playing', 'paused', 'over']);

const LOCK_DELAY_MS = 650;
// A vertical four-cell bar can complete four rows in one placement.
const CLEAR_POINTS = [0, 100, 260, 480, 760];
const BASE_LOCK_POINTS = 5;
const PERFECT_CLEAR_BONUS = 400;
// Clockwise wall-kick columns, tried in strict order. No vertical kicks.
const KICK_COLUMNS = [0, -1, 1, -2, 2];

// --- PRNG -----------------------------------------------------------------
// Explicit uint32 LCG. State is a uint32 stored on the game; stepping it is
// deterministic, so a seed fully reproduces a run.
function nextState(state) {
  return (Math.imul(state >>> 0, 1664525) + 1013904223) >>> 0;
}

// --- geometry -------------------------------------------------------------
function compareCell(a, b) {
  return a[0] - b[0] || a[1] - b[1];
}

function normalize(offsets) {
  let minRow = Infinity;
  let minCol = Infinity;
  for (const [r, c] of offsets) {
    if (r < minRow) minRow = r;
    if (c < minCol) minCol = c;
  }
  return offsets.map(([r, c]) => [r - minRow, c - minCol]).sort(compareCell);
}

function rotateClockwise(offsets) {
  // (r, c) -> (c, -r), then re-anchored to the origin by normalize.
  return normalize(offsets.map(([r, c]) => [c, -r]));
}

export function fallingOffsets(shapeId, rotation = 0) {
  if (!SHAPE_ID_SET.has(shapeId)) return [];
  const base = FALLING_SHAPES[shapeId];
  let offsets = normalize(base);
  const turns = (((rotation | 0) % 4) + 4) % 4;
  for (let i = 0; i < turns; i += 1) offsets = rotateClockwise(offsets);
  return offsets;
}

function pieceWidth(shapeId, rotation = 0) {
  return fallingOffsets(shapeId, rotation).reduce((max, [, c]) => Math.max(max, c), 0) + 1;
}

function spawnPiece(shapeId) {
  const col = Math.floor((BOARD_WIDTH - pieceWidth(shapeId, 0)) / 2);
  return { shapeId, rotation: 0, row: 0, col };
}

function canPlace(board, shapeId, rotation, row, col) {
  const offsets = fallingOffsets(shapeId, rotation);
  if (offsets.length === 0) return false;
  for (const [dr, dc] of offsets) {
    const r = row + dr;
    const c = col + dc;
    if (c < 0 || c >= BOARD_WIDTH || r < 0 || r >= BOARD_HEIGHT) return false;
    if (board[r * BOARD_WIDTH + c] !== null) return false;
  }
  return true;
}

function isGrounded(board, piece) {
  return !canPlace(board, piece.shapeId, piece.rotation, piece.row + 1, piece.col);
}

function restingRow(board, piece) {
  let row = piece.row;
  while (canPlace(board, piece.shapeId, piece.rotation, row + 1, piece.col)) row += 1;
  return row;
}

// --- bag / draw -----------------------------------------------------------
// Fisher-Yates over the 8 ids using the game's PRNG state.
function shuffleBag(state) {
  const bag = SHAPE_IDS.slice();
  let s = state;
  for (let i = bag.length - 1; i > 0; i -= 1) {
    s = nextState(s);
    const j = Math.floor((s / 0x100000000) * (i + 1));
    const tmp = bag[i];
    bag[i] = bag[j];
    bag[j] = tmp;
  }
  return [bag, s];
}

// Pull one id. Refills a fresh bag when empty; across that boundary, avoid an
// adjacent duplicate by swapping the first two ids only if the first equals the
// last id drawn. Returns the pulled id plus the new {bag, state, lastDrawn}.
function draw(bag, state, lastDrawn) {
  let current = bag;
  let s = state;
  if (current.length === 0) {
    const [fresh, nextS] = shuffleBag(s);
    s = nextS;
    if (fresh.length > 1 && fresh[0] === lastDrawn) {
      const tmp = fresh[0];
      fresh[0] = fresh[1];
      fresh[1] = tmp;
    }
    current = fresh;
  }
  const [id, ...rest] = current;
  return { id, bag: rest, state: s, lastDrawn: id };
}

// --- construction ---------------------------------------------------------
export function newFallingGame(seed = Date.now() >>> 0) {
  let state = seed >>> 0;
  let bag = [];
  let lastDrawn = null;

  const first = draw(bag, state, lastDrawn);
  ({ bag, state, lastDrawn } = first);
  const second = draw(bag, state, lastDrawn);
  ({ bag, state, lastDrawn } = second);
  const third = draw(bag, state, lastDrawn);
  ({ bag, state, lastDrawn } = third);

  return {
    board: new Array(CELL_COUNT).fill(null),
    piece: spawnPiece(first.id),
    next: [second.id, third.id],
    bag,
    rng: state,
    lastDrawn,
    score: 0,
    lines: 0,
    level: 1,
    maxClear: 0,
    lockCount: 0,
    gravityMs: 0,
    groundedMs: 0,
    status: 'playing',
    lastLock: null,
  };
}

// --- gravity --------------------------------------------------------------
export function gravityInterval(lines) {
  const level = 1 + Math.floor(lines / 5);
  return Math.max(220, 1100 - 110 * (level - 1));
}

// --- board mutation (pure) ------------------------------------------------
function stamp(board, piece) {
  const next = board.slice();
  for (const [dr, dc] of fallingOffsets(piece.shapeId, piece.rotation)) {
    next[(piece.row + dr) * BOARD_WIDTH + (piece.col + dc)] = piece.shapeId;
  }
  return next;
}

// Remove every complete row and let the rest settle to the bottom.
function rowIsFull(board, row) {
  const start = row * BOARD_WIDTH;
  return board.slice(start, start + BOARD_WIDTH).every((cell) => cell !== null);
}

function clearRows(board) {
  const fullRows = Array.from({ length: BOARD_HEIGHT }, (_, row) => row).filter((row) => rowIsFull(board, row));
  if (fullRows.length === 0) return { board, rows: [] };

  const full = new Set(fullRows);
  const kept = [];
  for (let r = 0; r < BOARD_HEIGHT; r += 1) {
    if (!full.has(r)) kept.push(board.slice(r * BOARD_WIDTH, (r + 1) * BOARD_WIDTH));
  }
  const next = new Array(CELL_COUNT).fill(null);
  const offset = (BOARD_HEIGHT - kept.length) * BOARD_WIDTH;
  for (let i = 0; i < kept.length; i += 1) {
    const dest = offset + i * BOARD_WIDTH;
    for (let c = 0; c < BOARD_WIDTH; c += 1) next[dest + c] = kept[i][c];
  }
  return { board: next, rows: fullRows };
}

function lockPiece(game) {
  const piece = game.piece;
  const stamped = stamp(game.board, piece);
  const { board, rows } = clearRows(stamped);
  const cells = rows.flatMap((row) => Array.from({ length: BOARD_WIDTH }, (_, col) => ({
    row, col, shapeId: stamped[row * BOARD_WIDTH + col],
  })));
  const cleared = rows.length;
  const perfect = cleared > 0 && board.every((cell) => cell === null);
  const points = BASE_LOCK_POINTS + CLEAR_POINTS[cleared] + (perfect ? PERFECT_CLEAR_BONUS : 0);

  const lines = game.lines + cleared;
  const pulled = draw(game.bag, game.rng, game.lastDrawn);
  const spawned = spawnPiece(game.next[0]);
  const topOut = !canPlace(board, spawned.shapeId, spawned.rotation, spawned.row, spawned.col);

  return {
    ...game,
    board,
    piece: topOut ? null : spawned,
    next: [game.next[1], pulled.id],
    bag: pulled.bag,
    rng: pulled.state,
    lastDrawn: pulled.lastDrawn,
    score: game.score + points,
    lines,
    level: 1 + Math.floor(lines / 5),
    maxClear: Math.max(game.maxClear, cleared),
    lockCount: game.lockCount + 1,
    gravityMs: 0,
    groundedMs: 0,
    status: topOut ? 'over' : 'playing',
    lastLock: { rows, cells, lines: cleared, points, perfect },
  };
}

// --- actions --------------------------------------------------------------
function moveLateral(game, delta) {
  const p = game.piece;
  if (!canPlace(game.board, p.shapeId, p.rotation, p.row, p.col + delta)) return game;
  // Lateral motion never resets the grounded/gravity counters.
  return { ...game, piece: { ...p, col: p.col + delta } };
}

function rotate(game) {
  const p = game.piece;
  const rotation = (p.rotation + 1) % 4;
  for (const kick of KICK_COLUMNS) {
    const col = p.col + kick;
    if (canPlace(game.board, p.shapeId, rotation, p.row, col)) {
      // Rotation (even one that lifts the piece into the air) keeps the counter.
      return { ...game, piece: { ...p, rotation, col } };
    }
  }
  return game; // no-op on failure
}

function softDrop(game) {
  const p = game.piece;
  if (!canPlace(game.board, p.shapeId, p.rotation, p.row + 1, p.col)) return game;
  return { ...game, piece: { ...p, row: p.row + 1 }, gravityMs: 0 };
}

function hardDrop(game) {
  const p = game.piece;
  return lockPiece({ ...game, piece: { ...p, row: restingRow(game.board, p) } });
}

function tickGrounded(game, elapsedMs) {
  const groundedMs = game.groundedMs + elapsedMs;
  if (groundedMs >= LOCK_DELAY_MS) return lockPiece(game);
  return { ...game, groundedMs };
}

function tick(game, elapsedMs) {
  if (!(typeof elapsedMs === 'number' && Number.isFinite(elapsedMs) && elapsedMs > 0)) return game;
  const p = game.piece;

  if (isGrounded(game.board, p)) return tickGrounded(game, elapsedMs);

  const interval = gravityInterval(game.lines);
  let gravityMs = game.gravityMs + elapsedMs;
  let row = p.row;
  while (gravityMs >= interval && canPlace(game.board, p.shapeId, p.rotation, row + 1, p.col)) {
    row += 1;
    gravityMs -= interval;
  }
  if (row === p.row) return { ...game, gravityMs };
  const piece = { ...p, row };
  if (isGrounded(game.board, piece)) {
    return tickGrounded({ ...game, piece, gravityMs: 0 }, gravityMs);
  }
  return { ...game, piece, gravityMs };
}

export function stepFallingGame(game, action) {
  if (!action || typeof action.type !== 'string') return game;

  if (action.type === 'pause') {
    return game.status === 'playing' ? { ...game, status: 'paused' } : game;
  }
  if (action.type === 'resume') {
    return game.status === 'paused' ? { ...game, status: 'playing' } : game;
  }

  // Everything else only runs on a live piece; never pushes clocks otherwise.
  if (game.status !== 'playing' || !game.piece) return game;

  switch (action.type) {
    case 'left': return moveLateral(game, -1);
    case 'right': return moveLateral(game, 1);
    case 'rotate': return rotate(game);
    case 'softDrop': return softDrop(game);
    case 'hardDrop': return hardDrop(game);
    case 'tick': return tick(game, action.elapsedMs);
    default: return game;
  }
}

// --- ghost ----------------------------------------------------------------
export function ghostRow(game) {
  if (!game || !game.piece) return null;
  return restingRow(game.board, game.piece);
}

// --- validation -----------------------------------------------------------
const isU32 = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
const isCount = (n) => Number.isSafeInteger(n) && n >= 0;
const isMs = (n, limit) => Number.isFinite(n) && n >= 0 && n < limit;

function isValidPiece(board, piece) {
  if (!piece || typeof piece !== 'object') return false;
  if (!SHAPE_ID_SET.has(piece.shapeId)) return false;
  if (!Number.isInteger(piece.rotation) || piece.rotation < 0 || piece.rotation > 3) return false;
  if (!Number.isInteger(piece.row) || !Number.isInteger(piece.col)) return false;
  // Cells must sit in-bounds on empty board cells — a stored overlap is corrupt.
  return canPlace(board, piece.shapeId, piece.rotation, piece.row, piece.col);
}

// True for an intact persisted snapshot (lastLock is ephemeral and ignored).
export function isFallingGame(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return false;
  const g = snapshot;

  if (!Array.isArray(g.board) || g.board.length !== CELL_COUNT) return false;
  if (!Array.from(g.board).every((c) => c === null || SHAPE_ID_SET.has(c))) return false;
  for (let row = 0; row < BOARD_HEIGHT; row += 1) {
    if (rowIsFull(g.board, row)) return false;
  }

  if (!STATUSES.has(g.status)) return false;

  if (g.status === 'over' ? g.piece !== null : !isValidPiece(g.board, g.piece)) return false;

  if (!Array.isArray(g.next) || g.next.length !== 2 || !g.next.every((id) => SHAPE_ID_SET.has(id))) return false;
  if (!Array.isArray(g.bag) || g.bag.length >= SHAPE_IDS.length || new Set(g.bag).size !== g.bag.length || !Array.from(g.bag).every((id) => SHAPE_ID_SET.has(id))) return false;
  if (!isU32(g.rng)) return false;
  if (!SHAPE_ID_SET.has(g.lastDrawn) || g.lastDrawn !== g.next[1]) return false;

  if (!isCount(g.score) || !isCount(g.lines) || !isCount(g.maxClear) || !isCount(g.lockCount)) return false;
  if (g.level !== 1 + Math.floor(g.lines / 5) || g.maxClear > 4) return false;
  if (!isMs(g.gravityMs, gravityInterval(g.lines)) || !isMs(g.groundedMs, LOCK_DELAY_MS)) return false;

  return true;
}
