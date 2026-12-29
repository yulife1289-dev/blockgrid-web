import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dragTarget, measurePickup } from '../src/placement.js';
import { shapesForRule } from '../src/gameLogic.js';

test('snap holds through sub-cell jitter and refuses out-of-board fallback', () => {
  const geometry = {x:20,y:20,size:36,pitch:40,grabRow:0,grabCol:0,lift:0,rows:1,cols:1};
  const at = (x,previous) => dragTarget(geometry,{x,y:20},previous).origin;
  assert.deepEqual(at(42,[0,0]),[0,0]);
  assert.deepEqual(at(45,[0,0]),[0,1]);
  assert.deepEqual(at(38,[0,1]),[0,1]);
  assert.equal(at(-20,[0,0]),null);
  assert.equal(at(340,[0,7]),null);
});

test('touch and mouse can reach all four corners from every occupied grab point of every shape', () => {
  const rect = (left,top,size) => ({getBoundingClientRect:()=>({left,top,width:size,height:size})});
  const original = globalThis.window;
  try {
    globalThis.window = {innerHeight:568};
    for (const shape of shapesForRule()) {
      const cols = 1 + Math.max(...shape.offsets.map(([,c])=>c));
      const rows = 1 + Math.max(...shape.offsets.map(([r])=>r));
      const children = Array.from({length:cols*rows},(_,i)=>rect(16*(i%cols),16*Math.floor(i/cols),14));
      const source = {querySelector:()=>({children})};
      for (const [r,c] of shape.offsets) for (const pointerType of ['touch','mouse']) {
        const event = {clientX:c*16+7,clientY:r*16+7,pointerType};
        const g = measurePickup({children:[rect(12,144,33),rect(49,144,33)]},source,event,{shape});
        assert.deepEqual([g.grabRow,g.grabCol],[r,c]);
        for (const row of [0,8-rows]) for (const col of [0,8-cols]) {
          const point = {x:g.x+(col+c)*37,y:g.y+(row+r)*37+g.lift};
          assert.ok(point.y<window.innerHeight);
          assert.deepEqual(dragTarget(g,point).origin,[row,col]);
        }
      }
    }
  } finally {
    if (original) globalThis.window = original;
    else delete globalThis.window;
  }
});
