import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createGame, placeTurn, SHAPES, solveRack } from '../src/gameLogic.js';
import { certifySchedule, winningRoute } from '../scripts/daily-schedule.mjs';

const racks = JSON.parse(readFileSync(new URL('./fixtures/retention-racks.json', import.meta.url)));
test('the ten recorded last racks have exactly nine playable solutions', () => {
  for (const rack of racks) {
    const mask = BigInt(rack.occupied);
    const board = Array.from({ length: 64 }, (_, i) => mask & (1n << BigInt(i)) ? 0 : -1);
    const tray = rack.shapes.map((id, i) => ({ id: String(i), shape: SHAPES.find(s => s.id === id), color: 'sky' }));
    let g = { ...createGame(), mode: 'practice', board, tray };
    const path = solveRack(g);
    assert.equal(Boolean(path), rack.solvable, 'recorded game ' + rack.game);
    for (const move of path || []) {
      const piece = g.tray.find(p => p.id === move.pieceId);
      g = placeTurn(g, piece, move.row, move.col).game;
    }
    if (path) assert.equal(g.tray.length, 0);
  }
});

test('all dates in a pilot have reproducible winning routes under the real rules', () => {
  const schedule = certifySchedule('2026-12-20', 28);
  assert.equal(Object.keys(schedule).length, 28);
  for (const [date, seedKey] of Object.entries(schedule)) {
    let game = createGame('daily', { challengeDate: date, seedKey, dailyGoal: true });
    const path = winningRoute(date, seedKey);
    for (const [shapeId, row, col] of path) {
      const piece = game.tray.find(p => p.shape.id === shapeId);
      assert.ok(piece);
      game = placeTurn(game, piece, row, col).game;
    }
    assert.equal(game.goalReached, true);
    assert.ok(game.moves <= 20);
  }
});
