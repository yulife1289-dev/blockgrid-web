import { isLeaderboardConfigured, submitLeaderboardScore } from './leaderboard.js';

const prefix = 'blockgrid-pending-score:';
const pending = new Map();
let flushing;
let generation = 0;

export function queueScore({ playerName, score, gameId, ruleVersion = 'v1' }) {
  if (!isLeaderboardConfigured || !playerName || !gameId || !Number.isSafeInteger(score) || score <= 0) return;
  const item = { playerName, score, gameId, ruleVersion };
  generation += 1;
  pending.set(gameId, item);
  try { localStorage.setItem(prefix + gameId, JSON.stringify(item)); } catch { /* Keep a memory copy. */ }
}

async function deliver() {
  const delivered = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) continue;
      const item = JSON.parse(localStorage.getItem(key));
      if (item?.gameId) pending.set(item.gameId, item);
    }
  } catch { /* Use the items from this session. */ }
  for (const [id, item] of pending) {
    try { await submitLeaderboardScore(item); }
    catch { continue; }
    pending.delete(id);
    try { localStorage.removeItem(prefix + id); } catch { /* Server also deduplicates by gameId. */ }
    delivered.push(id);
  }
  return delivered;
}

export function flushScores() {
  if (!flushing) flushing = (async () => {
    const ids = new Set();
    let before;
    do {
      before = generation;
      for (const id of await deliver()) ids.add(id);
    } while (generation !== before);
    return [...ids];
  })().finally(() => { flushing = null; });
  return flushing;
}
