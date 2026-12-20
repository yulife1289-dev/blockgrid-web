import test from 'node:test';
import assert from 'node:assert/strict';
import { optionsFor } from '../src/rollout.js';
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
