import test from 'node:test';
import assert from 'node:assert/strict';
import { optionsFor, retryOptionsFor } from '../src/rollout.js';
import { createGame } from '../src/gameLogic.js';
import { perArm } from '../scripts/experiment-size.mjs';
const date = '2027-01-02';
const calendar = { [date]: date + '/3' };
test('daily cohorts share the certified seed, classic experiments are sequential, winners can be toggled independently', () => {
  const byArm = new Map();
  for (let i=0; i<80; i++) {
    const id='browser-'+i;
    const opts = optionsFor('daily', date, id, {VITE_EXPERIMENT_STAGE:'daily'}, calendar);
    assert.equal(opts.seedKey, calendar[date]);
    assert.equal(opts.ruleVersion, 'v1');
    assert.deepEqual(opts, optionsFor('daily',date,id,{VITE_EXPERIMENT_STAGE:'daily'},calendar));
    byArm.set(opts.experiment.arm,opts.dailyGoal);
    assert.equal(optionsFor('classic', date, id,{VITE_EXPERIMENT_STAGE:'daily'},calendar).experiment.stage,'baseline');
    const pool=optionsFor('classic',date,id,{VITE_EXPERIMENT_STAGE:'pool',VITE_REPLAY_WINNER:'on'},calendar);
    assert.equal(pool.replayEnabled,true);
    assert.equal(pool.ruleVersion==='v2',pool.experiment.arm==='treatment');
  }
  assert.deepEqual(Object.fromEntries(byArm), {control:false,treatment:true});
  assert.equal(optionsFor('daily',date,'xx',{VITE_DAILY_WINNER:'on'},{}).dailyGoal,false);
  assert.equal(perArm(0.25),1251);
});

test('effects runs in both modes with a browser-stable arm (no seed cert), independent winner flag, old stages intact', () => {
  const arms = new Set();
  for (let i=0; i<80; i++) {
    const id='browser-'+i;
    const c = optionsFor('classic', date, id, {VITE_EXPERIMENT_STAGE:'effects'}, {});
    const d = optionsFor('daily', date, id, {VITE_EXPERIMENT_STAGE:'effects'}, {}); // uncertified daily still applies
    assert.equal(c.experiment.stage,'effects');
    assert.equal(d.experiment.stage,'effects');
    assert.equal(c.experiment.arm, d.experiment.arm);      // same arm across modes
    assert.equal(c.effectsEnabled, c.experiment.arm==='treatment');
    assert.equal(d.effectsEnabled, d.experiment.arm==='treatment');
    arms.add(c.experiment.arm);
    // effects must not flip the older experiments' outputs
    assert.equal(c.replayEnabled,false);
    assert.equal(c.ruleVersion,'v1');
    assert.equal(d.dailyGoal,false);
    // winner flag rolls effects out independently of experiment assignment, default off
    assert.equal(optionsFor('classic',date,id,{VITE_EFFECTS_WINNER:'on'},{}).effectsEnabled,true);
    assert.equal(optionsFor('daily',date,id,{},{}).effectsEnabled,false);
  }
  assert.deepEqual([...arms].sort(), ['control','treatment']);
});

test('daily retry replays the earlier board/goal but re-reads live effects + experiment tag', () => {
  // treatment id under the effects stage, so the live arm turns effects on
  const treatId = Array.from({length:80},(_,i)=>'browser-'+i)
    .find(id => optionsFor('daily',date,id,{VITE_EXPERIMENT_STAGE:'effects'},{}).experiment.arm==='treatment');

  // 1) saved baseline attempt (effects off), retried while effects treatment is live
  const baseline = createGame('daily', optionsFor('daily',date,treatId,{},calendar));
  assert.equal(baseline.effectsEnabled, false);
  const r1 = retryOptionsFor(baseline, date, treatId, {VITE_EXPERIMENT_STAGE:'effects'}, {});
  assert.equal(r1.effectsEnabled, true);              // fresh rollout, not the pinned off
  assert.equal(r1.experiment.stage, 'effects');       // entering effects, tagged correctly
  assert.equal(r1.seedKey, baseline.seedKey);         // same board
  assert.equal(r1.ruleVersion, baseline.ruleVersion);
  assert.equal(r1.dailyGoal, baseline.dailyGoal);     // promised goal preserved
  const replay = createGame('daily', r1);
  assert.deepEqual(replay.tray.map(p=>p.id), baseline.tray.map(p=>p.id)); // identical deal

  // 2) retired effects attempt (effects on), retried after rollback (no stage, no winner)
  const withFx = createGame('daily', optionsFor('daily',date,treatId,{VITE_EXPERIMENT_STAGE:'effects'},{}));
  assert.equal(withFx.effectsEnabled, true);
  const r2 = retryOptionsFor(withFx, date, treatId, {}, {});
  assert.equal(r2.effectsEnabled, false);             // leaving effects, flag off
  assert.equal(r2.experiment.stage, 'baseline');
  assert.equal(r2.seedKey, withFx.seedKey);

  // 3) same-game resume stays pinned: the saved object itself carries its arm/flag,
  // retry never mutates it
  assert.equal(withFx.effectsEnabled, true);
  assert.equal(withFx.experiment.stage, 'effects');

  // honesty: a preserved goal that disagrees with the live daily assignment is
  // not mislabeled as the daily A/B cohort
  const dailyId = Array.from({length:80},(_,i)=>'browser-'+i)
    .find(id => optionsFor('daily',date,id,{VITE_EXPERIMENT_STAGE:'daily'},calendar).dailyGoal===true);
  const noGoal = { challengeDate:date, seedKey:calendar[date], ruleVersion:'v1', dailyGoal:false };
  const r3 = retryOptionsFor(noGoal, date, dailyId, {VITE_EXPERIMENT_STAGE:'daily'}, calendar);
  assert.equal(r3.dailyGoal, false);                  // preserved compatibility
  assert.equal(r3.experiment.stage, 'baseline');      // not counted in daily A/B
});
