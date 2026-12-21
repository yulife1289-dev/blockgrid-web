import { getClient, isSupabaseConfigured } from './supabase.js';

export const MAX_PLAYER_NAME_LENGTH = 20;

export function normalizePlayerName(value = '') {
  return String(value)
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, MAX_PLAYER_NAME_LENGTH);
}

export function isValidPlayerName(value) {
  return normalizePlayerName(value).length > 0;
}

// Each rule version has its own public leaderboard.
const STORES = {
  v1: 'leaderboard_entries',
  v2: 'leaderboard_entries_v2',
};

function storeFor(ruleVersion) {
  if (!Object.hasOwn(STORES, ruleVersion)) throw new Error('Unknown leaderboard rule version');
  return STORES[ruleVersion];
}

// Sync, driven by valid config — the SDK is only loaded by the async calls below.
export const isLeaderboardConfigured = isSupabaseConfigured;

const ENTRY_COLS = 'id, player_name, score, created_at';

function mapEntry(entry) {
  return {
    id: entry.id,
    playerName: entry.player_name,
    score: Number(entry.score),
    createdAt: entry.created_at,
  };
}

export async function fetchLeaderboard(limit = 50, ruleVersion = 'v1') {
  const client = await getClient();
  if (!client) return [];

  const { data, error } = await client
    .from(storeFor(ruleVersion))
    .select(ENTRY_COLS)
    .eq('mode', 'classic')
    .order('score', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) throw error;
  return (data || []).map(mapEntry);
}

export async function submitLeaderboardScore({ playerName, score, gameId, ruleVersion = 'v1' }) {
  const client = await getClient();
  if (!client) throw new Error('Leaderboard is not configured');

  const safeName = normalizePlayerName(playerName);
  const safeScore = Number(score);
  if (!gameId || !isValidPlayerName(safeName) || !Number.isInteger(safeScore) || safeScore <= 0) {
    throw new Error('Invalid leaderboard entry');
  }

  const table = storeFor(ruleVersion);

  // Retry-idempotent: a resubmit of the same gameId is ignored (no overwrite).
  // ON CONFLICT DO NOTHING returns the inserted row only; an empty result means
  // the row already existed, so we fetch and return it unchanged.
  const { data, error } = await client
    .from(table)
    .upsert(
      { game_id: gameId, player_name: safeName, mode: 'classic', score: safeScore },
      { onConflict: 'game_id', ignoreDuplicates: true },
    )
    .select(ENTRY_COLS);

  if (error) throw error;
  if (data && data.length) return mapEntry(data[0]);

  const existing = await client
    .from(table)
    .select(ENTRY_COLS)
    .eq('game_id', gameId)
    .single();
  if (existing.error) throw existing.error;
  return mapEntry(existing.data);
}
