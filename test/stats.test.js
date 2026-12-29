import assert from 'node:assert/strict';
import test from 'node:test';
import { beginStats, recordTurn, earnedText } from '../src/sessionStats.js';

test('ties and reloads do not mint records, across refill and combo resets', () => {
  const game={moves:0,lines:0,combo:0,score:0,board:Array(64).fill(-1)};
  game.stats=beginStats(game,260);
  const tie=recordTurn(game,{...game,score:260,moves:1,lines:2,combo:1},260);
  assert.equal(tie.stats.record,false);
  const best=recordTurn(tie,{...tie,score:395,moves:2,lines:3,combo:2},260);
  const last=recordTurn(structuredClone(best),{...best,score:405,moves:3,combo:0},395);
  assert.deepEqual(last.stats,{partial:false,startBest:260,record:true,maxCombo:2,maxClear:2,perfects:2});
  assert.equal(game.stats.perfects,0);
  assert.equal(earnedText({perfect:true,lines:2,combo:2},285,'en',true),'Perfect clear · Double · Combo ×2 · +285');
});
test('limited history in old saves is marked, never fabricates records',()=>{
  const old={score:400,moves:5,lines:3,combo:2};
  const next=recordTurn(old,{...old,score:410,combo:0},500);
  assert.equal(next.stats.partial,true);
  assert.equal(next.stats.record,false);
  assert.equal(next.stats.maxCombo,2);
});
