import test from 'node:test';
import assert from 'node:assert/strict';
import { simulate, policies, mask, legal, project, solvable } from '../scripts/simulation-core.mjs';
import { createGame, shapesForRule, canPlace, placeTurn, solveRack } from '../src/gameLogic.js';
test('offline masks reproduce all official geometries and simultaneous clears',()=>{
  const g=createGame('classic',{seedKey:'test'});
  for(const shape of shapesForRule()){
    const piece={shape,id:'p',color:'sky'};
    const state={...g,mode:'practice',tray:[piece]};
    for(const idx of [0,9,27,47,63]){
      state.board=Array.from({length:64},(_,i)=>i!==idx&&((i>>3)===(idx>>3)||i%8===idx%8)?1:-1);
      const s=mask(state.board), moves=legal(s,state.tray);
      assert.equal(moves.length,Array.from({length:64},(_,i)=>canPlace(state.board,piece,i>>3,i%8)).filter(Boolean).length);
      for(const {m} of moves){
        const actual=placeTurn(state,piece,m.r,m.c);
        assert.deepEqual(project(s,m),{...mask(actual.game.board),lines:actual.linesCleared});
      }
      assert.equal(solvable(s,state.tray),!!solveRack(state));
    }
  }
  assert.equal(solvable(mask(g.board),g.tray,0),null);
});
test('fixed policies are reproducible and bands reconcile',()=>{
  for(const p of policies){
    const a=simulate('v2',p,3);
    assert.deepEqual(a,simulate('v2',p,3));
    assert.equal(Object.values(a.shapes).reduce((x,y)=>x+y),3*a.totals.racks);
    assert.equal(a.totals.terminal+a.capped,a.games);
  }
});
