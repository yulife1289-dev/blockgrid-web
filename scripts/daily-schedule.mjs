import { canPlace, createGame, placeTurn } from '../src/gameLogic.js';

const lengths = Array.from({ length: 16 }, (_, line) => Array.from({ length: 8 }, (_, i) => line < 8 ? line * 8 + i : i * 8 + line - 8));

// Choose a candidate cheaply, then apply it with the actual game engine.
function choose(game) {
  let best = null;
  for (const piece of game.tray) {
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      if (!canPlace(game.board, piece, row, col)) continue;
      const occupied = piece.shape.offsets.map(([dr, dc]) => (row + dr) * 8 + col + dc);
      const full = lengths.reduce((n, line) => n + Number(line.every(i => game.board[i] >= 0 || occupied.includes(i))), 0);
      if (!best || full > best.full) best = { piece, row, col, full };
    }
    if (best) break;
  }
  return best;
}

export function winningRoute(date, seedKey) {
  let game = createGame('daily', { challengeDate: date, seedKey, dailyGoal: true });
  const path = [];
  let lines = 0;
  for (let i = 0; i < 20 && !game.over; i++) {
    const move = choose(game);
    if (!move) return null;
    const result = placeTurn(game, move.piece, move.row, move.col);
    lines += result.linesCleared;
    path.push([move.piece.shape.id, move.row, move.col]);
    if (lines >= 5) return path;
    game = result.game;
  }
  return null;
}

export function certifySchedule(start = new Date().toISOString().slice(0, 10), days = 60) {
  const seeds = {};
  for (let offset = 0; offset < days; offset++) {
    const date = new Date(Date.parse(start) + offset * 86400000).toISOString().slice(0, 10);
    for (let attempt = 0; attempt < 128; attempt++) {
      const seed = attempt === 0 ? date : date + '/' + attempt;
      if (winningRoute(date, seed)) { seeds[date] = seed; break; }
    }
    if (!seeds[date]) throw new Error('Daily challenge certification failed: ' + date);
  }
  return seeds;
}
