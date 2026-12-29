import {test, expect} from '@playwright/test';
import {createGame, shapesForRule} from '../src/gameLogic.js';
const key='blockgrid-progress-v2';
async function restore(page,game,name=''){
  await page.addInitScript(({key,game,name})=>{
    if(sessionStorage.seeded)return;
    sessionStorage.seeded='yes';
    localStorage.setItem('blockgrid-settings',JSON.stringify({language:'en',playerName:name,soundOn:false,hapticsOn:false}));
    localStorage.setItem(key,JSON.stringify({version:2,active:'classic',slots:{classic:game,daily:{}},best:{v1:game.score,v2:0,daily:0},completedDates:[],legacyStreak:{day:null,count:0}}));
  },{key,game,name});
}
test('guest starts without a name and can resume offline',async({page,context})=>{
  await page.goto('./');
  await page.getByRole('button',{name:'開始經典模式'}).click();
  await expect(page.locator('.board')).toBeVisible();
  const id=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.classic.gameId,key);
  await page.evaluate(async()=>{await navigator.serviceWorker.ready;if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}))});
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.board')).toBeVisible();
  expect(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.classic.gameId,key)).toBe(id);
});
test('anonymous classic requires explicit validated public submission; reload does not duplicate it',async({page})=>{
  const submitted=[];
  await page.route('https://blockgrid-test.invalid/**',r=>{
    if(r.request().method()==='POST')submitted.push(r.request().postDataJSON());
    return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify([{id:1,player_name:'One',score:280}])});
  });
  await restore(page,{...createGame('classic'),over:true,score:280});
  await page.goto('./');
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/new best/i)).toHaveCount(0);
  expect(submitted).toHaveLength(0);
  await dialog.getByRole('button',{name:/submit|leaderboard/i}).first().click();
  const input=dialog.getByRole('textbox');
  await input.fill('  ');await input.press('Enter');
  expect(submitted).toHaveLength(0);
  await input.fill('  One  ');await input.press('Enter');
  await expect.poll(()=>submitted.length).toBe(1);
  expect(submitted[0]).toMatchObject({score:280,player_name:'One'});
  await expect.poll(()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.classic.leaderboardSubmitted,key)).toBe(true);
  await page.reload();await expect(page.getByRole('dialog')).toBeVisible();
  expect(submitted.length).toBe(1);
});
test('longest pieces and utilities fit in the first viewport at all target sizes',async({page})=>{
  const game=createGame('classic');
  game.tray=['line5','vertical5','T'].map((id,i)=>({id:String(i),color:'sky',shape:shapesForRule().find(s=>s.id===id)}));
  await restore(page,game,'QA');
  await page.goto('./');
  await page.locator('.board').waitFor();
  for(const [width,height] of [[320,568],[375,667],[390,844],[393,852],[430,932],[768,1024],[1440,900],[844,390]]){
    await page.setViewportSize({width,height});
    await page.waitForTimeout(260);
    const failed=await page.evaluate(()=>{
      const rect=e=>e.getBoundingClientRect(),errors=[];
      for(const el of document.querySelectorAll('.game-header button,.board,.tray,.tray-piece')){
        const r=rect(el);if(!r.width)continue;
        if(r.bottom>innerHeight+1||r.top<0||r.left<0||r.right>innerWidth+1||r.width<44||r.height<44)errors.push([el.className,r.toJSON()]);
        const piece=el.querySelector(':scope > .piece-shape');
        if(piece){
          const p=rect(piece);
          if(p.left<r.left-1||p.right>r.right+1||p.top<r.top-1||p.bottom>r.bottom+1)errors.push(['piece overflow',p.toJSON()]);
        }
      }
      return errors;
    });
    expect(failed, width+'x'+height).toEqual([]);
  }
});

test('a live full clear updates exactly one session summary and never replays it',async({page})=>{
  const game=createGame('classic',{seedKey:'test'});
  game.board.fill(1,0,7);
  game.tray=['dot','square2'].map(id=>({id,color:'sky',shape:shapesForRule().find(s=>s.id===id)}));
  game.stats={partial:false,record:false,startBest:0,maxCombo:0,maxClear:0,perfects:0};
  await page.emulateMedia({reducedMotion:'reduce'});
  await restore(page,game);
  await page.goto('./');
  await page.locator('.tray-piece').first().click();
  await page.locator('[data-row="0"][data-col="7"]').click();
  await expect(page.locator('.turn-reward')).toContainText('Perfect clear');
  await expect(page.locator('.ce-fragment,.ce-shard,.ce-perimeter-wave')).toHaveCount(0);
  const current=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.classic,key);
  expect(current.stats).toMatchObject({perfects:1,record:true,maxClear:1,maxCombo:1});
  expect(current.score).toBe(110);
  await page.reload();await page.locator('.tray-piece').first().waitFor();
  await expect(page.locator('.turn-reward,.clear-effect-overlay')).toHaveCount(0);
});

test('guest daily terminal loss is not submitted; replay keeps the daily rules',async({page})=>{
  const game=createGame('daily',{challengeDate:'2026-12-20',dailyGoal:true,seedKey:'2026-12-20/3'});
  const scorePosts=[];
  page.on('request',r=>{if(r.url().includes('leaderboard_entries')&&r.method()==='POST')scorePosts.push(r.url())});
  await page.addInitScript(({game,key})=>{
    localStorage.setItem(key,JSON.stringify({version:2,active:'daily:'+game.challengeDate,slots:{classic:null,daily:{[game.challengeDate]:{...game,over:true,moves:20,lines:4,score:230}}},best:{daily:230},completedDates:[],legacyStreak:{day:null,count:0}}));
  },{game,key});
  await page.goto('./');
  await page.getByRole('dialog').getByRole('button',{name:/重試挑戰|再玩一次/}).click();
  const retry=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.daily['2026-12-20'],key);
  expect(retry).toMatchObject({score:0,seedKey:game.seedKey,dailyGoal:true,tray:game.tray});
  expect(scorePosts).toHaveLength(0);
});

test('a personal record, combo and simultaneous clear survive reload without competing announcements',async({page})=>{
  const game=createGame('classic',{seedKey:'stats',ruleVersion:'v2'});
  game.tray=['dot','square3'].map(id=>({id,color:'sky',shape:shapesForRule().find(s=>s.id===id)}));
  game.board=game.board.map((_,i)=>(i+(i>>3))%2?1:-1);
  for(let i=1;i<8;i++)game.board[i]=game.board[i*8]=1;
  game.stats={partial:false,startBest:0,record:false,perfects:0,maxCombo:4,maxClear:1};
  game.combo=4;
  await restore(page,game);
  await page.goto('./');
  await page.locator('.tray-piece').first().click();
  const crossing = page.locator('[data-row="0"][data-col="0"]');
  await crossing.focus();
  await expect(page.locator('.clear-target')).toHaveCount(15);
  await expect(page.locator('.cross-target')).toHaveCount(1);
  await expect(page.locator('.prediction')).toContainText('Cross clear');
  await crossing.click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.getByText('New best!')).toHaveCount(1);
  await expect(dialog.getByRole('status')).toContainText('Combo ×5');
  await dialog.getByRole('button',{name:'Stats'}).click();
  await expect(dialog.locator('dd')).toHaveText(['2','5','2','0']);
  await page.reload();
  await expect(dialog.getByRole('status')).toHaveCount(0);
  await dialog.getByRole('button',{name:'Stats'}).click();
  await expect(dialog.locator('dd')).toHaveText(['2','5','2','0']);
  await dialog.getByRole('button',{name:'Play again'}).click();
  await expect(dialog).toHaveCount(0);
  const run=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.classic,key);
  expect(run.stats).toMatchObject({startBest:360,record:false,maxCombo:0,maxClear:0,perfects:0});
});

test('a guest declining the leaderboard can replay without any score request or pending entry',async({page})=>{
  const posts=[];
  page.on('request',r=>{if(r.url().includes('leaderboard_entries')&&r.method()==='POST')posts.push(r.url())});
  await restore(page,{...createGame('classic'),over:true,score:60});
  await page.goto('./');
  await page.getByRole('button',{name:'Submit score'}).click();
  await page.getByRole('button',{name:'Skip'}).click();
  await page.getByRole('button',{name:'Play again'}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(posts).toEqual([]);
  expect(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('blockgrid-pending-score')))).toEqual([]);
});

test('a guest setting a display name does not silently consent to automatic submission',async({page})=>{
  const posts=[];
  page.on('request',r=>{if(r.url().includes('leaderboard_entries')&&r.method()==='POST')posts.push(r.url())});
  const game=createGame('classic');
  game.tray=['dot','square3'].map(id=>({id,color:'forest',shape:shapesForRule().find(s=>s.id===id)}));
  game.board=game.board.map((_,i)=>(i+(i>>3))%2?1:-1);
  await restore(page,game);
  await page.goto('./');
  await page.getByRole('button',{name:'Settings',exact:true}).click();
  await page.getByRole('textbox').fill('Guest');
  await page.getByRole('textbox').press('Enter');
  await page.reload();
  await page.locator('.tray-piece').first().click();
  await page.locator('[data-row="0"][data-col="0"]').click();
  await expect(page.getByRole('button',{name:'Submit score'})).toBeVisible();
  expect(posts).toEqual([]);
});

test('cancelling a practice hint clears its selection and the same hint can be requested again',async({page})=>{
  const g = createGame('classic',{replayEnabled:true});
  const tray = [0,1,2].map(i=>({id:String(i),shape:shapesForRule().find(s=>s.id==='dot'),color:'sky'}));
  await restore(page,{...g,over:true,score:260,leaderboardSubmitted:true,replayEnabled:true,
    lastRack:{board:Array(64).fill(-1),tray,score:90,combo:0}},'QA');
  await page.goto('./');
  await page.getByRole('button',{name:/retry the last three/i}).click();
  const practice = page.locator('.practice-content');
  const hint = practice.locator('.ghost-action');
  await hint.click();
  await expect(practice.locator('.preview-valid')).toHaveCount(1);
  await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
  await expect(practice.locator('.tray-piece.selected')).toHaveCount(0);
  await practice.locator('.board-cell').first().click();
  await expect(practice.locator('.tray-piece')).toHaveCount(3);
  await hint.click();
  await expect(practice.locator('.preview-valid')).toHaveCount(1);
  await practice.locator('.preview-valid').first().click();
  await expect(practice.locator('.tray-piece')).toHaveCount(2);
  expect(await page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.classic.score,key)).toBe(260);
});
