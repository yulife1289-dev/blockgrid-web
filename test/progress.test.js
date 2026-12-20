import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/gameLogic.js';
import { loadProgress, saveGame, setActive, activeGame, recordCredit } from '../src/retentionState.js';

const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v),
} });
const today = new Date().toISOString().slice(0,10);
const yesterday = new Date(Date.parse(today)-86400000).toISOString().slice(0,10);

test('migration, slot switching, refresh, delayed submission and late daily credits', () => {
  const legacy = { ...createGame('daily'), score: 30 };
  delete legacy.challengeDate;
  storage.set('blockgrid-settings', JSON.stringify({ game: legacy, streak: 8, dailyDone: yesterday, bestScore: 100 }));
  let p = loadProgress();
  assert.equal(activeGame(p).gameId, legacy.gameId);
  assert.equal(p.slots.daily.legacy.score, 30);
  p = setActive(p, null);
  assert.equal(activeGame(loadProgress()), null);
  const classic = createGame('classic');
  p = saveGame(p, classic);
  const daily = { ...createGame('daily'), challengeDate: today };
  p = saveGame(p, daily);
  assert.equal(p.slots.classic.gameId, classic.gameId);
  assert.equal(activeGame(loadProgress()).gameId, daily.gameId);
  p = saveGame(p, { ...classic, leaderboardSubmitted: true }, { activate: false });
  assert.equal(activeGame(p).gameId, daily.gameId);
  assert.equal(p.slots.classic.leaderboardSubmitted, true);
  const newClassic = createGame();
  p = saveGame(p, newClassic);
  p = saveGame(p, { ...classic, leaderboardSubmitted: true }, { activate: false });
  assert.equal(p.slots.classic.gameId, newClassic.gameId);
  p = recordCredit(p, today);
  assert.equal(p.streak, 9);
  assert.equal(recordCredit(p, today).completedDates.length, 2);
  p = saveGame(p, { ...newClassic, mode: 'practice', score: 9999 });
  assert.equal(p.best.v1, 100);
});
