export const BOARD_SIZE = 8;
export const EMPTY = -1;
export const COLORS = ['coral', 'mustard', 'sky', 'forest'];

export const SHAPES = [
  { id: 'dot', offsets: [[0, 0]] },
  { id: 'square2', offsets: [[0, 0], [0, 1], [1, 0], [1, 1]] },
  { id: 'line3', offsets: [[0, 0], [0, 1], [0, 2]] },
  { id: 'line4', offsets: [[0, 0], [0, 1], [0, 2], [0, 3]] },
  { id: 'line5', offsets: [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]] },
  { id: 'corner', offsets: [[0, 0], [0, 1], [1, 0]] },
  { id: 'corner-right', offsets: [[0, 0], [0, 1], [1, 1]] },
  { id: 'corner-down', offsets: [[0, 0], [1, 0], [1, 1]] },
  { id: 'corner-left', offsets: [[0, 1], [1, 0], [1, 1]] },
  { id: 'L', offsets: [[0, 0], [1, 0], [2, 0], [2, 1]] },
  { id: 'T', offsets: [[0, 0], [0, 1], [0, 2], [1, 1]] },
  { id: 'S', offsets: [[1, 0], [1, 1], [0, 1], [0, 2]] },
];

export const todayKey = () => new Date().toISOString().slice(0, 10);

function makeRng(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

function dateSeed(date = todayKey()) {
  return [...date].reduce((total, character) => (total * 31 + character.charCodeAt(0)) >>> 0, 17);
}

function makeBoard() {
  return Array.from({ length: BOARD_SIZE * BOARD_SIZE }, () => EMPTY);
}

function makeGameId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function boardIndex(row, col) {
  return row * BOARD_SIZE + col;
}

export function cellsFor(piece, row, col) {
  return piece.shape.offsets.map(([rowOffset, colOffset]) => [row + rowOffset, col + colOffset]);
}

// Movement in px before a press-and-hold counts as a drag rather than a tap.
export const DRAG_THRESHOLD = 7;

export function isDragGesture(start, point, threshold = DRAG_THRESHOLD) {
  return Math.hypot(point.x - start.x, point.y - start.y) >= threshold;
}

// Pure nearest-grid hit test. Uses the real cell pitch when CSS gap/padding are
// supplied, so a pointer landing in a gap snaps to the nearest cell center.
// Returns null when the pointer is off the board unless `clamp` is set (used
// while dragging, so the preview sticks to the nearest edge cell).
export function nearestCell(point, rect, options = {}) {
  const { size = BOARD_SIZE, clamp = false, gap = 0, padding = 0 } = options;
  if (!point || !rect || rect.width <= 0 || rect.height <= 0) return null;
  const contentWidth = rect.width - padding * 2;
  const contentHeight = rect.height - padding * 2;
  const cellWidth = (contentWidth - gap * (size - 1)) / size;
  const cellHeight = (contentHeight - gap * (size - 1)) / size;
  if (cellWidth <= 0 || cellHeight <= 0) return null;
  const right = Number.isFinite(rect.right) ? rect.right : rect.left + rect.width;
  const bottom = Number.isFinite(rect.bottom) ? rect.bottom : rect.top + rect.height;
  const colRaw = Math.round((point.x - rect.left - padding - cellWidth / 2) / (cellWidth + gap)) || 0;
  const rowRaw = Math.round((point.y - rect.top - padding - cellHeight / 2) / (cellHeight + gap)) || 0;
  const inside = point.x >= rect.left + padding && point.x <= right - padding
    && point.y >= rect.top + padding && point.y <= bottom - padding;
  if (clamp) {
    const col = Math.min(size - 1, Math.max(0, colRaw));
    const row = Math.min(size - 1, Math.max(0, rowRaw));
    return [row, col];
  }
  if (!inside || rowRaw < 0 || rowRaw >= size || colRaw < 0 || colRaw >= size) return null;
  return [rowRaw, colRaw];
}

export function canPlace(board, piece, row, col) {
  return cellsFor(piece, row, col).every(([cellRow, cellCol]) => (
    cellRow >= 0 && cellRow < BOARD_SIZE &&
    cellCol >= 0 && cellCol < BOARD_SIZE &&
    board[boardIndex(cellRow, cellCol)] === EMPTY
  ));
}

function canPlaceAnywhere(board, piece) {
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let col = 0; col < BOARD_SIZE; col += 1) {
      if (canPlace(board, piece, row, col)) return true;
    }
  }
  return false;
}

function makeTray(random, board = makeBoard()) {
  const options = [...SHAPES];
  const tray = [];
  for (let index = 0; index < 3; index += 1) {
    const placeable = options.filter((shape) => canPlaceAnywhere(board, { shape }));
    const pool = placeable.length ? placeable : options;
    const shape = pool[Math.floor(random() * pool.length)];
    const optionIndex = options.findIndex((candidate) => candidate.id === shape.id);
    if (optionIndex >= 0) options.splice(optionIndex, 1);
    tray.push({
      id: `${shape.id}-${index}-${Math.floor(random() * 100000)}`,
      shape,
      color: COLORS[Math.floor(random() * COLORS.length)],
    });
  }
  return tray;
}

export function createGame(mode = 'classic') {
  const random = makeRng(mode === 'daily' ? dateSeed() : Math.floor(Math.random() * 0xffffffff));
  const board = makeBoard();
  return {
    mode,
    gameId: makeGameId(),
    board,
    tray: makeTray(random, board),
    score: 0,
    combo: 0,
    over: false,
    leaderboardSubmitted: false,
  };
}

export function scoreTurn(placedCells, linesCleared, combo) {
  return placedCells * 10 + linesCleared * 100 + Math.max(0, linesCleared - 1) * 50 + Math.max(0, combo - 1) * 25;
}

export function placeTurn(game, piece, row, col) {
  if (!canPlace(game.board, piece, row, col)) return null;
  const board = [...game.board];
  cellsFor(piece, row, col).forEach(([cellRow, cellCol]) => {
    board[boardIndex(cellRow, cellCol)] = COLORS.indexOf(piece.color);
  });
  const rows = Array.from({ length: BOARD_SIZE }, (_, rowIndex) => rowIndex)
    .filter((rowIndex) => board.slice(rowIndex * BOARD_SIZE, rowIndex * BOARD_SIZE + BOARD_SIZE).every((cell) => cell !== EMPTY));
  const columns = Array.from({ length: BOARD_SIZE }, (_, colIndex) => colIndex)
    .filter((colIndex) => Array.from({ length: BOARD_SIZE }, (_, rowIndex) => board[boardIndex(rowIndex, colIndex)]).every((cell) => cell !== EMPTY));
  const cleared = new Set();
  rows.forEach((clearRow) => Array.from({ length: BOARD_SIZE }, (_, clearCol) => cleared.add(`${clearRow}-${clearCol}`)));
  columns.forEach((clearCol) => Array.from({ length: BOARD_SIZE }, (_, clearRow) => cleared.add(`${clearRow}-${clearCol}`)));
  cleared.forEach((key) => {
    const [clearRow, clearCol] = key.split('-').map(Number);
    board[boardIndex(clearRow, clearCol)] = EMPTY;
  });
  const linesCleared = rows.length + columns.length;
  const combo = linesCleared ? game.combo + 1 : 0;
  const score = game.score + scoreTurn(piece.shape.offsets.length, linesCleared, combo);
  const tray = game.tray.filter((trayPiece) => trayPiece.id !== piece.id);
  const random = makeRng((game.score + score + board.reduce((total, value) => total + value + 1, 0) * 997) >>> 0);
  const nextTray = tray.length === 0 ? makeTray(random, board) : tray;
  const over = nextTray.length > 0 && nextTray.every((nextPiece) => !canPlaceAnywhere(board, nextPiece));
  return {
    game: { ...game, board, tray: nextTray, score, combo, over },
    cleared,
    linesCleared,
  };
}
