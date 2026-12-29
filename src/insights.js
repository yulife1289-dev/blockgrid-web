import { features } from './premium.js';
import { createTelemetry, insertSender, UX_EVENTS } from './telemetry.js';
import { getClient } from './supabase.js';

// Opt-in schema v3 events live in their own bounded outbox. A missing migration
// or a rollback cannot strand the existing first_move / end / daily queue.
let queue;
function getQueue(){
  if (!queue) queue=createTelemetry({ extended:true, sender:async batch=>{
    if(!features.insights)return [];
    const client=await getClient();
    return client ? insertSender(client)(batch) : [];
  }});
  return queue;
}
export function insight(type,game){
  if (!features.insights || !['classic','daily'].includes(game?.mode) || !UX_EVENTS.has(type)) return;
  return getQueue().trackEvent(type,game,{maxCombo:game.stats?.partial?null:game.stats?.maxCombo});
}
export function flushInsights(){
  if(features.insights)return getQueue().flushEvents();
}
export function trackTurn(previous,next){
  if(!features.insights)return;
  const lines=next.lines-(previous.lines||0);
  if(lines && next.lines===lines)insight('first_clear',next);
  if(next.combo===2)insight('first_combo',next);
  if(lines>=2)insight('multi_clear',next);
  if(lines && next.board.every(v=>v<0))insight('perfect_clear',next);
  if(next.stats?.record && !previous.stats?.record)insight('personal_best',next);
  if(next.over)insight('session_summary',next);
}
