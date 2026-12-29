import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, getPlacementPreview, placeTurn, shapesForRule } from '../src/gameLogic.js';
import { SCENARIOS, createScenarioRun } from '../src/effectsScenarios.js';

for (const scenario of SCENARIOS) test('preview agrees with actual ' + scenario.id, () => {
  const { game, racks, targets } = createScenarioRun(scenario);
  let current = game;
  for (const [i, [r,c]] of targets.entries()) {
    current = { ...current, tray:racks[i], over:false };
    const piece = current.tray[0];
    const p = getPlacementPreview(current.board,piece,r,c,current.combo);
    const result = placeTurn(current,piece,r,c);
    assert.equal(p.valid,true);
    assert.equal(p.linesCleared,result.linesCleared);
    assert.equal(p.nextCombo,result.game.combo);
    assert.equal(p.expectedPoints,result.game.score-current.score);
    assert.deepEqual(p.completedRows,result.feedback?.rows || []);
    assert.deepEqual(p.completedColumns,result.feedback?.columns || []);
    assert.deepEqual(p.clearedCells,result.feedback?.cells || []);
    assert.equal(p.isCrossClear,['crossing','perfect'].includes(scenario.id));
    assert.equal(p.isPerfectClear,scenario.id==='perfect');
    if (p.isCrossClear) assert.equal(p.clearedCells.length,15);
    current = result.game;
  }
});

test('invalid preview never spends combo or awards points', () => {
  const g=createGame('classic'), piece={shape:shapesForRule()[1],color:'forest'};
  g.board[0]=0;
  for(const [r,c] of [[-1,1],[0,0],[7,7],[2,7],[1.5,1],[5,NaN]]) {
    const p=getPlacementPreview(g.board,piece,r,c,4);
    assert.equal(p.valid,false);
    assert.deepEqual([p.expectedPoints,p.nextCombo,p.linesCleared,p.clearedCells.length],[0,4,0,0]);
  }
});

test('all catalogs and edges match real placement including last-piece refill without mutating input or sampling RNG', () => {
  for (const catalogVersion of ['legacy','standard28','standard27']) for (const ruleVersion of ['v1','v2']) {
    const g=createGame('classic',{ruleVersion,catalogVersion,seedKey:'preview'});
    g.board.fill(1,0,5);g.combo=2;
    Object.freeze(g.board);
    for (const shape of shapesForRule(ruleVersion,catalogVersion)) {
      const piece={id:shape.id,shape,color:'sky'};
      const state={...g,tray:[piece]};
      const before=structuredClone(state);
      for(let r=0;r<8;r++)for(let c=0;c<8;c++){
        const result=placeTurn(state,piece,r,c);
        const random=Math.random;
        let preview;
        try {
          Math.random=()=>assert.fail('preview accessed random');
          preview=getPlacementPreview(state.board,piece,r,c,state.combo);
        } finally { Math.random=random; }
        assert.equal(preview.valid,!!result);
        if(!result)continue;
        assert.equal(preview.expectedPoints,result.game.score);
        assert.equal(preview.nextCombo,result.game.combo);
        assert.deepEqual(placeTurn(state,piece,r,c).game.tray,result.game.tray);
      }
      assert.deepEqual(state,before);
    }
  }
});
test('daily preview leaves subsequent deterministic sequence intact',()=>{
  const date='2026-12-25';
  let g=createGame('daily',{challengeDate:date,seedKey:date});
  let untouched=structuredClone(g);
  for(let n=0;n<15&&!g.over;n++){
    const moves=g.tray.flatMap(p=>Array.from({length:64},(_,i)=>[p,i>>3,i%8]));
    const m=moves.find(args=>getPlacementPreview(g.board,...args,g.combo).valid);
    g=placeTurn(g,...m).game;
    untouched=placeTurn(untouched,...m).game;
    assert.deepEqual(g,untouched);
  }
});
