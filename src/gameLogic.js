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

// v2 (classic only) adds a horizontal 2 plus the vertical transposes of every
// bar, so each length 2..5 is a direction group rather than a single horizontal
// id. line3/4/5 already live in SHAPES; only the missing pieces are added here.
const SHAPES_V2_EXTRA = [
  { id: 'line2', offsets: [[0, 0], [0, 1]] },
  { id: 'vertical2', offsets: [[0, 0], [1, 0]] },
  { id: 'vertical3', offsets: [[0, 0], [1, 0], [2, 0]] },
  { id: 'vertical4', offsets: [[0, 0], [1, 0], [2, 0], [3, 0]] },
  { id: 'vertical5', offsets: [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0]] },
];

// Direction groups: one selection weight per length, then equal among the legal
// directions. One entry per length keeps the per-length weight unchanged.
const V2_GROUPS = {
  len2: ['line2', 'vertical2'],
  len3: ['line3', 'vertical3'],
  len4: ['line4', 'vertical4'],
  len5: ['line5', 'vertical5'],
};

const SHAPES_V2 = [...SHAPES, ...SHAPES_V2_EXTRA];

// standard28: transpose-closed official catalog. All 17 v2 shapes plus the
// missing transposes/mirrors so every piece's transpose is also present:
// 1 dot + 2 squares + 8 bars + 4 short corners + 4 big L/J + 4 T + 4 S/Z + 1 plus.
const SHAPES_STANDARD28_EXTRA = [
  { id: 'square3', offsets: [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [2, 0], [2, 1], [2, 2]] },
  { id: 'J', offsets: [[0, 1], [1, 1], [2, 0], [2, 1]] },        // mirror of original long L
  { id: 'L-rot', offsets: [[0, 0], [0, 1], [0, 2], [1, 2]] },     // transpose of L
  { id: 'J-rot', offsets: [[0, 2], [1, 0], [1, 1], [1, 2]] },     // transpose of J
  { id: 'T-up', offsets: [[0, 1], [1, 0], [1, 1], [1, 2]] },
  { id: 'T-left', offsets: [[0, 1], [1, 0], [1, 1], [2, 1]] },
  { id: 'T-right', offsets: [[0, 0], [1, 0], [1, 1], [2, 0]] },
  { id: 'Z', offsets: [[0, 0], [0, 1], [1, 1], [1, 2]] },
  { id: 'S-rot', offsets: [[0, 1], [1, 0], [1, 1], [2, 0]] },     // transpose of S
  { id: 'Z-rot', offsets: [[0, 0], [1, 0], [1, 1], [2, 1]] },     // transpose of Z
  { id: 'plus', offsets: [[0, 1], [1, 0], [1, 1], [1, 2], [2, 1]] },
];

const SHAPES_STANDARD28 = [...SHAPES_V2, ...SHAPES_STANDARD28_EXTRA];
// standard27: the shipped default — standard28 with the plus removed, same order.
// standard28 is kept verbatim for already-started saves and deterministic daily
// retries that must replay their original deal.
const SHAPES_STANDARD27 = SHAPES_STANDARD28.filter((shape) => shape.id !== 'plus');

export const DEFAULT_CATALOG_VERSION = 'standard27';

export function shapesForRule(ruleVersion = 'v1', catalogVersion = DEFAULT_CATALOG_VERSION) {
  if (catalogVersion === 'standard27') return SHAPES_STANDARD27;
  if (catalogVersion === 'standard28') return SHAPES_STANDARD28;
  return ruleVersion === 'v2' ? SHAPES_V2 : SHAPES;
}

const DAILY_GOAL_MOVE_LIMIT = 20;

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

function makeTray(random, board = makeBoard(), catalog = SHAPES) {
  const options = [...catalog];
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

const shapeById = (id, shapes = SHAPES_V2) => shapes.find((shape) => shape.id === id);
const copyPiece = (piece) => ({ ...piece });

// v2 deal: 3 distinct selection entries (each group counts once, every other id
// once), preferring entries that have a legal placement. A chosen group picks
// equally among its legal directions, falling back to all directions. The
// catalog is a parameter so standard28 reuses the same one-entry-per-bar-length
// grouping; the default keeps legacy v2 RNG-for-RNG identical.
function makeTrayV2(random, board = makeBoard(), catalog = SHAPES_V2) {
  const grouped = new Set(Object.values(V2_GROUPS).flat());
  const entries = [
    ...Object.keys(V2_GROUPS).map((key) => ({ type: 'group', key })),
    ...catalog.filter((shape) => !grouped.has(shape.id)).map((shape) => ({ type: 'single', id: shape.id })),
  ];
  const directions = (entry) => (entry.type === 'single' ? [entry.id] : V2_GROUPS[entry.key]);
  const isLegalEntry = (entry) => directions(entry).some((id) => canPlaceAnywhere(board, { shape: shapeById(id, catalog) }));
  const tray = [];
  let remaining = entries;
  for (let index = 0; index < 3; index += 1) {
    const legal = remaining.filter(isLegalEntry);
    const pool = legal.length ? legal : remaining;
    const entry = pool[Math.floor(random() * pool.length)];
    remaining = remaining.filter((candidate) => candidate !== entry);
    const dirShapes = directions(entry).map((id) => shapeById(id, catalog));
    const legalDirs = dirShapes.filter((shape) => canPlaceAnywhere(board, { shape }));
    const dirPool = legalDirs.length ? legalDirs : dirShapes;
    const shape = dirPool[Math.floor(random() * dirPool.length)];
    tray.push({
      id: `${shape.id}-${index}-${Math.floor(random() * 100000)}`,
      shape,
      color: COLORS[Math.floor(random() * COLORS.length)],
    });
  }
  return tray;
}

// Catalog and dealer are chosen independently. Classic v2 always uses the
// grouped dealer (one selection entry per bar length, fair legal direction
// pick) regardless of catalog, so a standard classic v2 hand can never offer
// two directions of the same-length bar at once. Everyone else draws uniformly
// across the active pool. A save missing catalogVersion predates the field, so
// it must route to the legacy pool rather than inherit the new default — and
// since the effective rule is v2 only for classic, a malformed non-classic v2
// save still falls back to v1 shapes.
function dealTray(random, board, { mode, ruleVersion, catalogVersion }) {
  const isClassicV2 = ruleVersion === 'v2' && mode === 'classic';
  const catalog = shapesForRule(isClassicV2 ? 'v2' : 'v1', catalogVersion || 'legacy');
  return isClassicV2
    ? makeTrayV2(random, board, catalog)
    : makeTray(random, board, catalog);
}

function initialSeed(mode, { seedKey, challengeDate }) {
  if (seedKey != null) return dateSeed(String(seedKey));
  if (mode === 'daily') return dateSeed(challengeDate ?? todayKey());
  return Math.floor(Math.random() * 0xffffffff);
}

function snapshotRack(board, tray, score, combo) {
  return { board: [...board], tray: tray.map(copyPiece), score, combo };
}

export function createGame(mode = 'classic', options = {}) {
  const { ruleVersion = 'v1', challengeDate = null, dailyGoal = false, seedKey = null, catalogVersion = DEFAULT_CATALOG_VERSION } = options;
  const random = makeRng(initialSeed(mode, { seedKey, challengeDate }));
  const board = makeBoard();
  const tray = dealTray(random, board, { mode, ruleVersion, catalogVersion });
  const game = {
    mode,
    gameId: makeGameId(),
    ruleVersion,
    catalogVersion,
    challengeDate,
    seedKey,
    experiment: options.experiment,
    effectsEnabled: Boolean(options.effectsEnabled),
    replayEnabled: Boolean(options.replayEnabled),
    dailyGoal,
    board,
    tray,
    score: 0,
    combo: 0,
    moves: 0,
    lines: 0,
    goalReached: false,
    over: false,
    leaderboardSubmitted: false,
  };
  // Snapshot the rack at its start so practice/solve can replay it later.
  if (mode === 'classic') game.lastRack = snapshotRack(board, tray, 0, 0);
  return game;
}

export function scoreTurn(placedCells, linesCleared, combo) {
  return placedCells * 10 + linesCleared * 100 + Math.max(0, linesCleared - 1) * 50 + Math.max(0, combo - 1) * 25;
}

// Apply one placement and clear completed rows/columns simultaneously. Pure.
function resolveBoard(prevBoard, piece, row, col, clearedCells) {
  const board = [...prevBoard];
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
    const index = boardIndex(clearRow, clearCol);
    if (clearedCells) clearedCells.push({ row: clearRow, col: clearCol, color: COLORS[board[index]] });
    board[index] = EMPTY;
  });
  return { board, cleared, rows, columns, linesCleared: rows.length + columns.length };
}

// The only transition shared with previews. Never look at the tray, seed,
// previous score, clock or persistence here, even on the final piece.
function resolvePlacement(board, piece, row, col, combo) {
  const cells = [];
  const result = resolveBoard(board, piece, row, col, cells);
  const nextCombo = result.linesCleared ? (combo ?? 0) + 1 : 0;
  const expectedPoints = scoreTurn(piece.shape.offsets.length, result.linesCleared, nextCombo);
  return { ...result, cells, nextCombo, expectedPoints,
    perfect: result.linesCleared > 0 && result.board.every(cell => cell === EMPTY) };
}

export function getPlacementPreview(board, piece, row, col, combo = 0) {
  const positioned = Number.isInteger(row) && Number.isInteger(col) && piece?.shape?.offsets?.length;
  const placementCells = positioned ? cellsFor(piece, row, col) : [];
  if (!positioned || !canPlace(board, piece, row, col)) {
    return { valid: false, placementCells, completedRows: [], completedColumns: [], clearedCells: [],
      linesCleared: 0, nextCombo: combo, expectedPoints: 0, isCrossClear: false, isPerfectClear: false };
  }
  const { rows, columns, cells, linesCleared, nextCombo, expectedPoints, perfect } =
    resolvePlacement(board, piece, row, col, combo);
  return { valid: true, placementCells, completedRows: rows, completedColumns: columns, clearedCells: cells,
    linesCleared, nextCombo, expectedPoints, isCrossClear: rows.length > 0 && columns.length > 0, isPerfectClear: perfect };
}

export function placeTurn(game, piece, row, col) {
  if (game.over || !Number.isInteger(row) || !Number.isInteger(col)) return null;
  const offered = game.tray.find(candidate => candidate.id === piece?.id);
  if (!offered || !canPlace(game.board, offered, row, col)) return null;
  piece = offered;
  const { board, cleared, rows, columns, linesCleared, cells, nextCombo: combo, expectedPoints: points, perfect } =
    resolvePlacement(game.board, piece, row, col, game.combo);
  const score = (game.score ?? 0) + points;
  const moves = (game.moves ?? 0) + 1;
  const lines = (game.lines ?? 0) + linesCleared;
  const goalReached = Boolean(game.goalReached || (game.mode === 'daily' && game.dailyGoal
    && moves <= DAILY_GOAL_MOVE_LIMIT && lines >= 5));

  const tray = game.tray.filter((trayPiece) => trayPiece.id !== piece.id);
  const isPractice = game.mode === 'practice';
  let nextTray = tray;
  let lastRack = game.lastRack;
  if (!isPractice && tray.length === 0) {
    const random = makeRng((game.score + score + board.reduce((total, value) => total + value + 1, 0) * 997) >>> 0);
    nextTray = dealTray(random, board, { mode: game.mode, ruleVersion: game.ruleVersion, catalogVersion: game.catalogVersion });
    if (game.mode === 'classic') lastRack = snapshotRack(board, nextTray, score, combo);
  }

  const naturalOver = (nextTray.length > 0 && nextTray.every((nextPiece) => !canPlaceAnywhere(board, nextPiece)))
    || (isPractice && nextTray.length === 0);
  // dailyGoal: clear five lines by move 20 (inclusive) or the run ends. Once reached,
  // play continues normally until the board itself blocks out.
  const missed = game.dailyGoal && !goalReached && moves >= DAILY_GOAL_MOVE_LIMIT;
  const over = naturalOver || missed;

  // Ephemeral per-turn descriptor for effects; never persisted on the game.
  const feedback = linesCleared === 0 ? null : {
    rows,
    columns,
    cells,
    lines: linesCleared,
    combo,
    points,
    perfect,
  };

  return {
    game: { ...game, board, tray: nextTray, score, combo, moves, lines, goalReached, over, lastRack },
    cleared,
    linesCleared,
    feedback,
  };
}

// Find positions that place every piece in the rack snapshot (real clears
// between placements). Returns the placement list or null if unsolvable.
export function solveRack(snapshot) {
  if (!Array.isArray(snapshot?.board) || snapshot.board.length !== BOARD_SIZE ** 2
    || !Array.isArray(snapshot.tray) || snapshot.tray.length > 3
    || snapshot.tray.some(p => !Array.isArray(p?.shape?.offsets) || !p.shape.offsets.length)) return null;
  const search = (board, remaining, placements) => {
    if (remaining.length === 0) return placements;
    for (let i = 0; i < remaining.length; i += 1) {
      const piece = remaining[i];
      const rest = remaining.filter((_, index) => index !== i);
      for (let row = 0; row < BOARD_SIZE; row += 1) {
        for (let col = 0; col < BOARD_SIZE; col += 1) {
          if (!canPlace(board, piece, row, col)) continue;
          const { board: nextBoard } = resolveBoard(board, piece, row, col);
          const solved = search(nextBoard, rest, [...placements, { pieceId: piece.id, row, col }]);
          if (solved) return solved;
        }
      }
    }
    return null;
  };
  return search([...snapshot.board], snapshot.tray, []);
}

// Replay just the parent's last rack: same board/pieces, no refill, ends when
// all three are placed or none fit. Deep-copied so the parent is untouched.
export function createPracticeGame(parent) {
  const rack = parent?.lastRack;
  if (!rack || !Array.isArray(rack.tray)) return null;
  const board = [...rack.board];
  const tray = rack.tray.map(copyPiece);
  return {
    mode: 'practice',
    experiment: parent.experiment,
    gameId: 'practice-' + parent.gameId,
    ruleVersion: parent.ruleVersion,
    catalogVersion: parent.catalogVersion,
    board,
    tray,
    score: rack.score ?? 0,
    combo: rack.combo ?? 0,
    moves: 0,
    lines: 0,
    goalReached: false,
    over: tray.length === 0 || tray.every((piece) => !canPlaceAnywhere(board, piece)),
    leaderboardSubmitted: false,
  };
}
