import { COLORS, todayKey } from './gameLogic.js';

const STORAGE_KEY = 'blockgrid-progress-v2';
const LEGACY_KEY = 'blockgrid-settings';
let memory;
let volatileOnly = false;

function read(key) {
  try { return JSON.parse(globalThis.localStorage?.getItem(key) || 'null'); }
  catch { return null; }
}

function persist(progress) {
  memory = progress;
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(progress)); volatileOnly = false; }
  catch { volatileOnly = true; }
  return progress;
}

function isDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && new Date(value).toJSON()?.slice(0, 10) === value;
}

function validGame(g) {
  return g && ['classic', 'daily'].includes(g.mode) && Number.isSafeInteger(g.score) && g.score >= 0
    && Array.isArray(g.board) && g.board.length === 64 && g.board.every(cell => Number.isInteger(cell) && cell >= -1 && cell < COLORS.length)
    && Array.isArray(g.tray) && g.tray.length <= 3 && g.tray.every(p => p && typeof p.id === 'string' && COLORS.includes(p.color)
      && Array.isArray(p.shape?.offsets) && p.shape.offsets.length && p.shape.offsets.every(pair => Array.isArray(pair) && pair.length === 2 && pair.every(v => Number.isInteger(v) && v >= 0 && v < 8)));
}

function migrateGame(g) {
  if (!validGame(g)) return null;
  return { ...g, gameId: g.gameId || globalThis.crypto.randomUUID(), ruleVersion: 'v1', moves: g.moves || 0, lines: g.lines || 0,
    challengeDate: g.mode === 'daily' && isDay(g.challengeDate) ? g.challengeDate : null,
    dailyGoal: false, replayEnabled: false, leaderboardSubmitted: g.leaderboardSubmitted === true,
    experiment: { stage: 'baseline', arm: 'control' } };
}

function slotKey(g) { return g.mode === 'classic' ? 'classic' : `daily:${isDay(g.challengeDate) ? g.challengeDate : 'legacy'}`; }
function getSlot(p, key) { return key === 'classic' ? p.slots.classic : key?.startsWith('daily:') ? p.slots.daily[key.slice(6)] : null; }
export function activeGame(p) { return getSlot(p, p.active) || null; }
function setSlot(p, g) {
  return g.mode === 'classic' ? { ...p.slots, classic: g } : { ...p.slots, daily: { ...p.slots.daily, [slotKey(g).slice(6)]: g } };
}

function streakFor(p, today) {
  const days = new Set(p.completedDates);
  if (!days.size) return p.legacyStreak.count;
  const latest = [...days].sort().at(-1);
  if (Date.parse(today) - Date.parse(latest) > 86400000) return 0;
  let count = 0;
  for (let ms = Date.parse(latest); days.has(new Date(ms).toISOString().slice(0, 10)); ms -= 86400000) {
    count += 1;
    if (new Date(ms).toISOString().slice(0, 10) === p.legacyStreak.day) return count + Math.max(0, p.legacyStreak.count - 1);
  }
  return count;
}

function initial(legacy) {
  const day = isDay(legacy.dailyDone) ? legacy.dailyDone : null;
  const p = { version: 2, slots: { classic: null, daily: {} }, active: null,
    best: { v1: Number(legacy.bestScore) || 0, v2: 0, daily: 0 }, completedDates: day ? [day] : [],
    legacyStreak: { day, count: Math.max(0, Number(legacy.streak) || 0) }, streak: 0 };
  const game = migrateGame(legacy.game);
  if (game) { p.slots = setSlot(p, game); p.active = slotKey(game); }
  p.streak = streakFor(p, todayKey());
  return p;
}

export function loadProgress() {
  const saved = volatileOnly ? memory : read(STORAGE_KEY) || memory;
  if (saved?.version !== 2 || !saved.slots?.daily || !Array.isArray(saved.completedDates) || !saved.best || !saved.legacyStreak) return persist(initial(read(LEGACY_KEY) || {}));
  const slots = { classic: saved.slots.classic?.mode === 'classic' && validGame(saved.slots.classic) ? saved.slots.classic : null,
    daily: Object.fromEntries(Object.entries(saved.slots.daily).filter(([k, g]) => validGame(g) && g.mode === 'daily' && slotKey(g) === `daily:${k}`)) };
  const p = { ...saved, slots, completedDates: saved.completedDates.filter(isDay) };
  return { ...p, active: activeGame(p) ? p.active : null, streak: streakFor(p, todayKey()) };
}

export function setActive(progress, key) {
  const p = loadProgress();
  return persist({ ...p, active: getSlot(p, key) ? key : null });
}

export function saveGame(progress, game, { activate = true } = {}) {
  const p = loadProgress();
  if (!validGame(game)) return p;
  const key = slotKey(game);
  const stored = getSlot(p, key);
  const previous = getSlot(progress, key);
  if (stored && stored.gameId !== game.gameId && (!activate || (previous?.gameId !== stored.gameId && previous?.gameId === game.gameId))) return p;
  let next = game;
  if (stored?.gameId === game.gameId) {
    const ahead = (stored.moves || 0) > (game.moves || 0) || (stored.over && !game.over);
    next = { ...(ahead ? stored : game), leaderboardSubmitted: !!(stored.leaderboardSubmitted || game.leaderboardSubmitted),
      practiceUsed: !!(stored.practiceUsed || game.practiceUsed) };
  }
  const bucket = game.mode === 'daily' ? 'daily' : game.ruleVersion === 'v2' ? 'v2' : 'v1';
  return persist({ ...p, active: activate ? key : p.active, slots: setSlot(p, next), best: { ...p.best, [bucket]: Math.max(p.best[bucket] || 0, next.score) } });
}

export function recordCredit(progress, day) {
  const p = loadProgress();
  if (!isDay(day) || day > todayKey() || p.completedDates.includes(day)) return p;
  const next = { ...p, completedDates: [...p.completedDates, day].sort() };
  return persist({ ...next, streak: streakFor(next, todayKey()) });
}
