import { todayKey } from './gameLogic.js';
import { browserId } from './telemetry.js';

const env = import.meta.env || {};
const seeds = typeof __DAILY_SEEDS__ === 'undefined' ? {} : __DAILY_SEEDS__;

function inTreatment(id, stage) {
  let h = 2166136261;
  for (const c of stage + '/' + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) < 0x80000000;
}

export function optionsFor(mode, date, id, config, calendar) {
  let stage = config.VITE_EXPERIMENT_STAGE || 'baseline';
  const certified = !!calendar[date];
  const applicable = mode === 'classic' ? ['replay', 'pool'] : certified ? ['daily'] : [];
  if (!applicable.includes(stage)) stage = 'baseline';
  const b = stage !== 'baseline' && inTreatment(id, stage);
  const pool = mode === 'classic' && (stage === 'pool' ? b : config.VITE_POOL_WINNER === 'v2');
  const shortDaily = stage === 'daily' || config.VITE_DAILY_WINNER === 'on';
  const seedKey = mode === 'daily' ? (shortDaily && calendar[date]) || date : null;
  return {
    challengeDate: mode === 'daily' ? date : null,
    ruleVersion: pool ? 'v2' : 'v1',
    replayEnabled: mode === 'classic' && (stage === 'replay' ? b : config.VITE_REPLAY_WINNER === 'on'),
    dailyGoal: mode === 'daily' && certified && (stage === 'daily' ? b : config.VITE_DAILY_WINNER === 'on'),
    seedKey,
    experiment: { stage, arm: b ? 'treatment' : 'control' },
  };
}

export function newOptions(mode, challengeDate = todayKey()) {
  return optionsFor(mode, challengeDate, browserId(), env, seeds);
}
