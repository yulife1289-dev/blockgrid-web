import { test, expect } from '@playwright/test';
import { createGame, shapesForRule } from '../src/gameLogic.js';

const key='blockgrid-progress-v2';
const piece=(id,i)=>({id:id+i,shape:shapesForRule().find(s=>s.id===id),color:'sky'});
const saved=page=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)).slots.classic,key);
const cell=(page,r,c)=>page.locator(`[data-row="${r}"][data-col="${c}"]`);
async function seed(page,ids=['dot','dot','dot']){
  const g=createGame('classic',{seedKey:'premium',effectsEnabled:true});
  g.tray=ids.map(piece);
  g.board.fill(0,0,7);
  g.combo=2;
  await page.addInitScript(({g,key})=>{
    if(sessionStorage.init)return;
    sessionStorage.init='yes';
    localStorage.setItem(key,JSON.stringify({version:2,active:'classic',slots:{classic:g,daily:{}},
      best:{v1:800,v2:0,daily:0},completedDates:[],legacyStreak:{day:null,count:0}}));
    localStorage.setItem('blockgrid-settings',JSON.stringify({playerName:'QA',metricsAck:true,soundOn:false,hapticsOn:false,language:'en'}));
    window.AudioContext=class{constructor(){window.unexpectedAudio=true}};
    navigator.vibrate=()=>{window.unexpectedVibrate=true};
  },{g,key});
  await page.goto('./');
  await page.locator('.tray-piece').first().waitFor();
}
async function center(locator){
  const {x,y,width,height}=await locator.boundingBox();
  return [x+width/2,y+height/2];
}
const frame=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
test('keyboard preview is pure, resolves exactly and allows immediate next placement',async({page})=>{
  await seed(page);
  const before=await saved(page);
  await page.locator('.tray-piece').first().press('Enter');
  await cell(page,0,6).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.prediction')).toContainText('160');
  await expect(page.locator('.prediction')).toContainText('3');
  expect(await saved(page)).toEqual(before);
  await page.keyboard.press('Enter');
  await page.locator('.tray-piece').first().press('Enter');
  await cell(page,2,4).press('Space');
  const game=await saved(page);
  expect(game).toMatchObject({score:170,moves:2,combo:0,lines:1});
  expect(game.board[20]).toBe(2);
  expect(await page.evaluate(()=>!!(window.unexpectedAudio||window.unexpectedVibrate))).toBe(false);
});

test('mouse or real touch drops the exact outlined footprint once',async({page,context},info)=>{
  await seed(page,['T','dot','dot']);
  await page.waitForTimeout(300);
  const start=await center(page.locator('.tray-piece').first()), end=await center(cell(page,4,3));
  const touch=info.project.name==='touch';
  const client=touch?await context.newCDPSession(page):null;
  const send=(type,[x,y])=>client.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x,y,id:1}]});
  if(touch){await send('touchStart',start);await send('touchMove',end)}
  else {await page.mouse.move(...start);await page.mouse.down();await page.mouse.move(...end,{steps:5})}
  const outlined=page.locator('.board-cell.preview-valid');
  await expect(outlined).toHaveCount(4);
  await frame(page);
  const indices=await outlined.evaluateAll(els=>els.map(e=>8*Number(e.dataset.row)+Number(e.dataset.col)));
  expect((await saved(page)).moves).toBe(0);
  if(touch)await send('touchEnd',end);else await page.mouse.up();
  await expect.poll(async()=>(await saved(page)).moves).toBe(1);
  const after=await saved(page);
  expect(after.board.flatMap((v,i)=>v===2?[i]:[])).toEqual(indices);
  await page.locator('.tray-piece').first().click();
  await cell(page,7,7).click();
  expect((await saved(page)).moves).toBe(2);
});

test('escape, blur, cancellation and capture loss never commit or leave ghosts',async({page})=>{
  await seed(page);
  for(const action of ['pointercancel','lostpointercapture','blur','Escape']){
    const target=page.locator('.tray-piece').first();
    await page.mouse.move(...await center(target));await page.mouse.down();
    await page.mouse.move(...await center(cell(page,4,4)));await frame(page);
    await expect(page.locator('.preview-valid')).toHaveCount(1);
    if(action==='Escape')await page.keyboard.press(action);
    else if(action==='blur')await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
    else await target.evaluate((el,type)=>el.dispatchEvent(new PointerEvent(type,{pointerId:1,bubbles:true})),action);
    await page.mouse.up();
    await expect(page.locator('.preview-valid')).toHaveCount(0);
    expect((await saved(page)).moves).toBe(0);
  }
});

test('pause and resume clear the current interaction and restart gets fresh state',async({page})=>{
  await seed(page);
  const before=await saved(page);
  await page.locator('.tray-piece').first().click();
  await cell(page,0,7).focus();
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  await page.getByRole('button',{name:'Resume',exact:true}).click();
  await expect(page.locator('.preview-valid')).toHaveCount(0);
  expect(await saved(page)).toEqual(before);
  await page.getByRole('button',{name:'Pause',exact:true}).click();
  page.once('dialog',d=>d.accept());
  await page.getByRole('button',{name:'Restart',exact:true}).click();
  expect((await saved(page)).gameId).not.toBe(before.gameId);
});

test('a new drag interrupts an animation; an invalid release does not fall back to an earlier valid cell',async({page})=>{
  await seed(page);
  await page.locator('.tray-piece').first().click();
  await cell(page,0,7).click();
  await expect(page.locator('[data-tier="perfect"]')).toHaveCount(1);
  await page.mouse.move(...await center(page.locator('.tray-piece').first()));
  await page.mouse.down();
  await page.mouse.move(...await center(cell(page,2,2)),{steps:3});
  await frame(page);
  await expect(page.locator('.preview-valid')).toHaveCount(1);
  await expect(page.locator('.clear-effect-overlay')).toHaveCount(0);
  await page.mouse.move(2,2);
  await frame(page);await page.mouse.up();
  expect((await saved(page)).moves).toBe(1);
});
test('hovering occupied cells warns without scoring or saving, then the next legal tap works',async({page})=>{
  await seed(page);
  const before=await saved(page);
  await page.locator('.tray-piece').first().click();
  await cell(page,0,0).focus();
  await expect(page.locator('.preview-invalid')).toHaveCount(1);
  await cell(page,0,0).click();
  expect(await saved(page)).toEqual(before);
  await cell(page,7,7).click();
  expect((await saved(page)).board[63]).toBe(2);
});
test('a second pointer cannot take a captured piece or trigger a duplicate move',async({page,context},info)=>{
  if (info.project.name!=='touch') await page.setViewportSize({width:768,height:1024});
  await seed(page);
  const c=await context.newCDPSession(page);
  await c.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:2});
  const point=async(locator,id)=>{const [x,y]=await center(locator);return {x,y,id}};
  const send=(type,...touchPoints)=>c.send('Input.dispatchTouchEvent',{type,touchPoints});
  const from=await point(page.locator('.tray-piece').first(),1);
  const to=await point(cell(page,5,3),1);
  const another=await point(page.locator('.tray-piece').last(),2);
  await send('touchStart',from);
  await send('touchMove',to);
  await frame(page);
  await send('touchStart',to,another);
  await send('touchEnd');
  await frame(page);
  const game=await saved(page);
  expect(game.moves).toBeLessThanOrEqual(1);
  expect(game.tray.some(p=>p.id==='dot2')).toBe(true);
});

test('the first clear tip persists only after a real move and a skipped tip stays hidden',async({page})=>{
  await seed(page);
  const hints=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('blockgrid-settings')).hints);
  await page.locator('.tray-piece').first().press('Enter');
  await expect(page.locator('.coach')).toContainText('Drag');
  await cell(page,0,7).focus();
  await expect(page.locator('.coach')).toContainText('Fill a row');
  await expect(page.locator('.clear-target')).toHaveCount(8);
  await expect(page.locator('.perfect-target')).toHaveCount(1);
  expect(await hints()).toBeUndefined();
  await page.keyboard.press('Enter');
  expect(await hints()).toMatchObject({pickup:true,line:true});
  await page.reload();
  await page.locator('.tray-piece').first().press('Enter');
  await expect(page.locator('.coach')).toHaveCount(0);
  await page.evaluate(()=> {
    const key='blockgrid-settings';
    localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)),hints:{}}));
  });
  await page.reload();
  await page.locator('.tray-piece').first().press('Enter');
  await page.locator('.coach button').click();
  await page.reload();
  await page.locator('.tray-piece').first().press('Enter');
  await expect(page.locator('.coach')).toHaveCount(0);
});
