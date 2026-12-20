import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createGame, SHAPES, solveRack, todayKey } from '../src/gameLogic.js';

const progressKey = 'blockgrid-progress-v2';
const day = todayKey();
const dot = { id: 'test-dot', shape: SHAPES[0], color: 'sky' };
const fixtures = JSON.parse(readFileSync(new URL('../test/fixtures/retention-racks.json', import.meta.url)));
const getProgress = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)), progressKey);

async function seed(page, game, legacy = false) {
  await page.addInitScript(({ game, legacy, progressKey }) => {
    if (localStorage.getItem('e2e-seeded')) return;
    localStorage.setItem('e2e-seeded', '1');
    localStorage.setItem('blockgrid-settings', JSON.stringify({ playerName:'QA', language:'zh-Hant', soundOn:false, ...(legacy && {game}) }));
    if (!legacy) localStorage.setItem(progressKey, JSON.stringify({version:2,
      active:game.mode === 'daily' ? 'daily:'+game.challengeDate : 'classic',
      slots:{ classic:game.mode==='classic'?game:null,daily:game.mode==='daily'?{[game.challengeDate]:game}:{} },
      best:{v1:0,v2:0,daily:0}, completedDates:[],streak:0,legacyStreak:{day:null,count:0}}));
  }, {game,legacy,progressKey});
  await page.goto('./');
}

async function press(locator, project) {
  if (project==='touch') await locator.tap();
  else { await locator.focus(); await locator.press('Enter'); }
}
const cell = (scope,r,c) => scope.locator(`[data-row="${r}"][data-col="${c}"]`);

test.beforeEach(async ({context}) => {
  await context.route('https://blockgrid-test.invalid/**', route => route.fulfill({
    status:200, contentType:'application/json',body:'[]',
    headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'},
  }));
});

test('legacy daily 30 resumes the same hand after switching, refresh, and offline reload', async ({page,context},info) => {
  const daily = {...createGame('daily'), score:30, combo:2, board:Array(64).fill(-1)};
  daily.board[0]=0; delete daily.challengeDate;
  await seed(page,daily,true);
  await expect(page.locator('.mode-tag')).toContainText('每日');
  await press(page.getByRole('button',{name:'暫停',exact:true}),info.project.name);
  await press(page.getByRole('dialog').getByRole('button',{name:'回主畫面'}),info.project.name);
  await press(page.getByRole('button',{name:/開始經典模式/}),info.project.name);
  await expect(page.locator('.mode-tag')).toContainText('經典');
  await press(page.getByRole('button',{name:'暫停',exact:true}),info.project.name);
  await press(page.getByRole('dialog').getByRole('button',{name:'回主畫面'}),info.project.name);
  await press(page.getByRole('button',{name:/30/}),info.project.name);
  await expect(page.locator('.mode-tag')).toContainText('每日');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; if(!navigator.serviceWorker.controller) await new Promise(resolve=>navigator.serviceWorker.addEventListener('controllerchange',resolve,{once:true})); });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.mode-tag')).toContainText('每日');
  const p=await getProgress(page);
  expect(p.slots.daily.legacy).toMatchObject({gameId:daily.gameId,score:30,board:daily.board,tray:daily.tray,combo:2});
  expect(p.slots.classic.mode).toBe('classic');
});

test('twentieth move awards fifth line once, optional extension survives refresh', async ({page},info) => {
  const game={...createGame('daily',{dailyGoal:true,challengeDate:day,seedKey:day}),moves:19,lines:4,score:200,tray:[dot],experiment:{stage:'daily',arm:'treatment'}};
  game.board.fill(0,0,7);
  await seed(page,game);
  await press(page.locator('.tray-piece').first(),info.project.name);
  await press(cell(page,0,7),info.project.name);
  await expect(page.getByRole('dialog')).toBeVisible();
  const p=await getProgress(page);
  expect(p.completedDates).toEqual([day]);
  expect(p.slots.daily[day]).toMatchObject({lines:5,moves:20,goalReached:true});
  await press(page.getByRole('dialog').getByRole('button',{name:/繼續/}),info.project.name);
  await page.reload();
  await expect(page.locator('.board')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await getProgress(page)).completedDates).toEqual([day]);
});

test('last-rack practice finishes only after three legal pieces; official score stays fixed',async({page},info)=>{
  const f=fixtures[0];
  const occupied=BigInt(f.occupied);
  const rack={board:Array.from({length:64},(_,i)=>occupied&(1n<<BigInt(i))?0:-1),
    tray:f.shapes.map((id,i)=>({id:String(i),shape:SHAPES.find(s=>s.id===id),color:'sky'})),score:100,combo:0};
  const game={...createGame('classic'),over:true,score:4015,leaderboardSubmitted:true,replayEnabled:true,
    experiment:{stage:'replay',arm:'treatment'},lastRack:rack};
  await seed(page,game);
  await press(page.getByRole('button',{name:/最後三塊/}),info.project.name);
  const practice=page.locator('.practice-content');
  await expect(practice).toBeVisible();
  await press(practice.getByRole('button',{name:/提示/}),info.project.name);
  const path=solveRack(rack);
  for (const [i,m] of path.entries()) {
    const shape=rack.tray.find(p=>p.id===m.pieceId).shape.id;
    await press(practice.getByRole('button',{name:'選取 '+shape+' 方塊',exact:true}),info.project.name);
    await press(cell(practice,m.row,m.col),info.project.name);
    if(i<2) await expect(practice.locator('.practice-result')).toHaveCount(0);
  }
  await expect(practice.locator('.practice-result.ok')).toBeVisible();
  await page.reload();
  expect((await getProgress(page)).slots.classic).toMatchObject({gameId:game.gameId,score:4015,over:true,practiceUsed:true});
});

test('each ruleset reads and submits only its own leaderboard, including offline retries', async({page,context},info)=>{
  const bodies=[];
  const reads=[];
  let reject=true;
  await context.route('https://blockgrid-test.invalid/rest/v1/leaderboard_entries*',async route=>{
    const request=route.request();
    const table=new URL(request.url()).pathname.split('/').at(-1);
    if(request.method()==='POST'){
      bodies.push({table,data:request.postDataJSON()});
      if(reject) return route.fulfill({status:503,contentType:'application/json',body:'{"message":"temporarily offline"}'});
    } else if (request.method()==='GET') reads.push(table);
    return route.fulfill({status:200,contentType:'application/json',body:request.method()==='POST'
      ? JSON.stringify([{id:1,player_name:'QA',score:1234,created_at:new Date().toISOString()}]):'[]',
      headers:{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*'}});
  });
  const game={...createGame('classic',{ruleVersion:'v2'}),over:true,score:1234,experiment:{stage:'pool',arm:'treatment'}};
  await seed(page,game);
  await expect.poll(()=>bodies.length).toBeGreaterThan(0);
  reject=false;
  await page.evaluate(()=>window.dispatchEvent(new Event('online')));
  await expect.poll(async()=>(await getProgress(page)).slots.classic.leaderboardSubmitted).toBe(true);
  expect(bodies.every(b=>b.table==='leaderboard_entries_v2')).toBe(true);
  await press(page.getByRole('dialog').getByRole('button',{name:'回主畫面'}),info.project.name);
  await press(page.getByRole('button',{name:'排行榜',exact:true}),info.project.name);
  await expect.poll(()=>reads.includes('leaderboard_entries_v2')).toBe(true);
  await press(page.getByRole('tab').nth(0),info.project.name);
  await expect.poll(()=>reads.includes('leaderboard_entries')).toBe(true);
});

test('a missed goal can retry its original UTC date and seed',async({page},info)=>{
  const previous=new Date(Date.parse(day)-86400000).toISOString().slice(0,10);
  const options={challengeDate:previous,seedKey:previous+'/3',dailyGoal:true,experiment:{stage:'daily',arm:'treatment'}};
  const opening=createGame('daily',options);
  const game={...opening,over:true,moves:20,lines:4,score:530};
  await seed(page,game);
  await press(page.getByRole('dialog').getByRole('button',{name:/重試|再試|重新挑戰|再玩/}),info.project.name);
  const next=(await getProgress(page)).slots.daily[previous];
  expect(next.gameId).not.toBe(game.gameId);
  expect(next).toMatchObject({score:0,challengeDate:previous,seedKey:options.seedKey,dailyGoal:true,tray:opening.tray});
  expect((await getProgress(page)).completedDates).toEqual([]);
});
