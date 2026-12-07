import { createClient } from '@supabase/supabase-js';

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

const env = import.meta.env || {};
const supabaseUrl = env.VITE_SUPABASE_URL;
const supabaseAnonKey = env.VITE_SUPABASE_ANON_KEY;

let client = null;
if (supabaseUrl && supabaseAnonKey) {
  try {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  } catch {
    client = null;
  }
}

export const isLeaderboardConfigured = Boolean(client);

export async function fetchLeaderboard(limit = 50) {
  if (!client) return [];

  const { data, error } = await client
    .from('leaderboard_entries')
    .select('id, player_name, score, created_at')
    .eq('mode', 'classic')
    .order('score', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(limit);

  if (error) throw error;
  return (data || []).map((entry) => ({
    id: entry.id,
    playerName: entry.player_name,
    score: Number(entry.score),
    createdAt: entry.created_at,
  }));
}

export async function submitLeaderboardScore({ playerName, score, gameId }) {
  if (!client) throw new Error('Leaderboard is not configured');

  const safeName = normalizePlayerName(playerName);
  const safeScore = Number(score);
  if (!isValidPlayerName(safeName) || !Number.isInteger(safeScore) || safeScore <= 0) {
    throw new Error('Invalid leaderboard entry');
  }

  const { data, error } = await client
    .from('leaderboard_entries')
    .insert({
      game_id: gameId,
      player_name: safeName,
      mode: 'classic',
      score: safeScore,
    })
    .select('id, player_name, score, created_at')
    .single();

  if (error) throw error;
  return {
    id: data.id,
    playerName: data.player_name,
    score: Number(data.score),
    createdAt: data.created_at,
  };
}
