import { BOARD_SIZE } from './gameLogic.js';

// Measure only when the player picks up a piece. Use an actual occupied cell
// as the grab point, even when pressing the empty corner of an irregular shape.
export function measurePickup(board, source, event, piece) {
  const first = board.children[0].getBoundingClientRect();
  const pitch = board.children[1].getBoundingClientRect().left - first.left;
  const blocks = source.querySelector('.piece-shape').children;
  const rect = blocks[0].getBoundingClientRect();
  const cols = 1 + Math.max(...piece.shape.offsets.map(([,c]) => c));
  const rows = 1 + Math.max(...piece.shape.offsets.map(([r]) => r));
  const distance = ([r,c]) => {
    const cell = blocks[r * cols + c].getBoundingClientRect();
    return Math.hypot(event.clientX - cell.left - cell.width/2, event.clientY - cell.top - cell.height/2);
  };
  const [grabRow, grabCol] = piece.shape.offsets.reduce((a,b) => distance(a) <= distance(b) ? a : b);
  const x = first.left + first.width/2;
  const y = first.top + first.height/2;
  const freeBelow = Math.max(0, window.innerHeight - y - (BOARD_SIZE - rows + grabRow) * pitch - 6);
  const lift = event.pointerType === 'touch' ? Math.min(freeBelow, (rows - grabRow + .25) * pitch) : 0;
  return { x, y, pitch, grabRow, grabCol, lift, rows, cols, size:first.width,
    homeX:rect.left, homeY:rect.top, scale:rect.width / first.width };
}

// A dead band on each axis avoids jitter. Never search for a nearby legal move.
export function dragTarget(geometry, point, previous) {
  const {x, y, pitch, grabRow, grabCol, lift, rows, cols, size} = geometry;
  const left = point.x - grabCol * pitch;
  const top = point.y - grabRow * pitch - lift;
  const snap = (value, prev) => Math.abs(value - prev) < .61 ? prev : Math.round(value);
  const col = snap((left - x) / pitch, previous?.[1]);
  const row = snap((top - y) / pitch, previous?.[0]);
  const intersects = row > -rows && col > -cols && row < BOARD_SIZE && col < BOARD_SIZE;
  return { origin:intersects ? [row,col] : null, left:left-size/2, top:top-size/2 };
}
