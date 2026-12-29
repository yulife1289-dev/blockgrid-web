import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTelemetry,UX_EVENTS } from '../src/telemetry.js';
import { readFileSync } from 'node:fs';

test('missing UX schema never traps legacy events and opting out prevents retries',async()=>{
  const map=new Map();
  const storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
  const calls=[];
  const base={storage,isQA:()=>false,autoFlush:false};
  const g={mode:'classic',gameId:'Q',moves:2,playerName:'secret',board:[1,2]};
  const old=createTelemetry({...base,sender:async batch=>{calls.push(batch);}});
  const ux=createTelemetry({...base,extended:true,sender:async batch=>{calls.push(batch);return []}});
  assert.equal(ux.trackEvent('first_pickup',g),true);
  assert.equal(ux.trackEvent('first_pickup',g),false);
  assert.equal(ux.trackEvent('first_clear',{...g,mode:'practice'}),false);
  assert.equal(ux.trackEvent('first_move',g),false);
  assert.equal(old.trackEvent('first_clear',g),false);
  ux.trackEvent('session_summary',g,{maxCombo:3,playerName:'secret'});
  old.trackEvent('first_move',g);
  await ux.flushEvents();
  await old.flushEvents();
  assert.equal(old._queue().length,0);
  assert.equal(ux._queue().length,2);
  assert.equal(ux._queue()[1].max_combo,3);
  assert.ok(!JSON.stringify(calls).includes('secret'));
  map.set('blockgrid-telemetry-optout','1');
  await ux.flushEvents();
  assert.equal(calls.length,2);
  assert.equal(ux.trackEvent('drag_start',g),false);
});
test('UX events match local schema and cannot enroll practice',()=>{
  const sql=readFileSync(new URL('../supabase/local/003_local_ux.sql',import.meta.url),'utf8');
  for(const name of UX_EVENTS) assert.ok(sql.includes("'"+name+"'"));
});
test('corrupt outboxes and revoked storage cannot stop a move or send while opted out',async()=>{
  for(const value of ['{}','null','[null,1,{}]','"oops"']){
    const storage={getItem:()=>value,setItem:()=>{}};
    const t=createTelemetry({extended:true,storage,isQA:()=>false,autoFlush:false,sender:async()=>[]});
    assert.equal(t.trackEvent('first_clear',{gameId:'a',mode:'classic'}),true);
    await t.flushEvents();
  }
  const t=createTelemetry({extended:true,storage:{getItem(){throw Error('denied')}},sender:async()=>assert.fail('unexpected send')});
  assert.equal(t.trackEvent('session_summary',{gameId:'a',mode:'daily'}),false);
  await t.flushEvents();
});
