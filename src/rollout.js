import { todayKey, DEFAULT_CATALOG_VERSION } from './gameLogic.js';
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
  // effects runs in both modes and needs no certified seed; it never gates on `certified`.
  const applicable = mode === 'classic' ? ['replay', 'pool', 'effects'] : [...(certified ? ['daily'] : []), 'effects'];
  if (!applicable.includes(stage)) stage = 'baseline';
  // inTreatment ignores mode, so the effects arm is stable per browser across classic/daily.
  const b = stage !== 'baseline' && inTreatment(id, stage);
  const pool = mode === 'classic' && (stage === 'pool' ? b : config.VITE_POOL_WINNER === 'v2');
  const shortDaily = stage === 'daily' || config.VITE_DAILY_WINNER === 'on';
  const seedKey = mode === 'daily' ? (shortDaily && calendar[date]) || date : null;
  return {
    challengeDate: mode === 'daily' ? date : null,
    ruleVersion: pool ? 'v2' : 'v1',
    catalogVersion: DEFAULT_CATALOG_VERSION,
    replayEnabled: mode === 'classic' && (stage === 'replay' ? b : config.VITE_REPLAY_WINNER === 'on'),
    dailyGoal: mode === 'daily' && certified && (stage === 'daily' ? b : config.VITE_DAILY_WINNER === 'on'),
    effectsEnabled: stage === 'effects' ? b : config.VITE_EFFECTS_WINNER === 'on',
    seedKey,
    experiment: { stage, arm: b ? 'treatment' : 'control' },
  };
}

export function newOptions(mode, challengeDate = todayKey()) {
  return optionsFor(mode, challengeDate, browserId(), env, seeds);
}

// Options for a NEW official daily retry of `prior`: replay the same board
// (seedKey), scoring (ruleVersion) and promised goal (dailyGoal), but take the
// CURRENT effects rollout + experiment tag — a prior attempt must not pin a
// stale effects arm/flag after rollout or rollback. A returning prior-date
// retry whose preserved goal no longer matches the live daily assignment is not
// labeled as the daily A/B, so it can't contaminate that cohort.
export function retryOptionsFor(prior, date, id, config, calendar) {
  const fresh = optionsFor('daily', prior.challengeDate ?? date, id, config, calendar);
  const dailyGoal = Boolean(prior.dailyGoal);
  const experiment = fresh.experiment.stage === 'daily' && dailyGoal !== fresh.dailyGoal
    ? { stage: 'baseline', arm: 'control' }
    : fresh.experiment;
  return {
    challengeDate: prior.challengeDate ?? null,
    seedKey: prior.seedKey ?? null,
    ruleVersion: prior.ruleVersion || 'v1',
    // Prior's named catalog sticks; a prior without the field retries as legacy.
    catalogVersion: prior.catalogVersion || 'legacy',
    dailyGoal,
    effectsEnabled: fresh.effectsEnabled,
    replayEnabled: false,
    experiment,
  };
}

export function retryOptions(prior, challengeDate = todayKey()) {
  return retryOptionsFor(prior, challengeDate, browserId(), env, seeds);
}
