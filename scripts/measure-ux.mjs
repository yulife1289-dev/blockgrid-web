import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { createGame, shapesForRule } from '../src/gameLogic.js'
import { mkdir } from 'node:fs/promises'
const out=process.argv[2]; if(!out) throw new Error('Provide a screenshot directory'); await mkdir(out,{recursive:true})
const app=createServer(async(req,res)=>{try{const file=req.url.slice('/blockgrid-web/'.length)||'index.html'; if(!/^(assets\/)?[\w.-]+$/.test(file))throw Error(); const buf=await readFile('./dist/'+file);res.writeHead(200,{'content-type':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':'text/html'});res.end(buf)}catch{res.writeHead(404);res.end()}})
await new Promise(r=>app.listen(0,'127.0.0.1',r))
const browser=await chromium.launch({channel:'chrome'})
try{
const game=createGame('classic',{seedKey:'baseline'});game.tray=['line5','vertical5','T'].map((id,i)=>({id,shape:shapesForRule().find(s=>s.id===id),color:['coral','sky','mustard'][i]}));game.board.fill(3,0,3);game.score=1240;game.combo=3;game.effectsEnabled=true;game.moves=12;game.lines=5
for(const [width,height] of [[320,568],[375,667],[390,844],[393,852],[430,932],[768,1024],[1440,900],[844,390]]){
 const page=await browser.newPage({viewport:{width,height},serviceWorkers:'block'})
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(['warning','error'].includes(m.type()))errors.push(m.text().slice(0,80))})
 await page.route('https://**/*',r=>r.fulfill({status:200,body:'',contentType:'text/css'}))
 await page.addInitScript(g=>{if(sessionStorage.stats)return;localStorage.setItem('blockgrid-settings',JSON.stringify({playerName:'QA',soundOn:false,hapticsOn:false}));localStorage.setItem('blockgrid-progress-v2',JSON.stringify({version:2,active:'classic',slots:{classic:g,daily:{}},best:{v1:2300,v2:0,daily:0},completedDates:[],streak:0,legacyStreak:{day:null,count:0}}))},game)
 await page.goto('http://127.0.0.1:'+app.address().port+'/blockgrid-web/');await page.locator('.tray-piece').first().waitFor()
 await page.waitForTimeout(350)
 await page.screenshot({path:out+'/'+width+'.png'})
 console.log(JSON.stringify(await page.evaluate(()=>{const box=s=>document.querySelector(s).getBoundingClientRect();const t=box('.tray'),b=box('.board'),p=box('button[aria-label="暫停"]'),s=box('.tray-piece .piece-shape'),target=box('.tray-piece');return {title:document.title,w:innerWidth,h:innerHeight,board:Math.round(b.width),trayBottom:Math.round(t.bottom),pauseOverTray:p.top<t.bottom&&p.bottom>t.top&&p.left<t.right,pieceW:Math.round(s.width),targetW:Math.round(target.width),preview:document.querySelectorAll('.preview-valid').length,overlay:!!document.querySelector('vite-error-overlay')}})),JSON.stringify(errors))
 await page.locator('.tray-piece').first().click()
 await page.locator('[data-row="0"][data-col="3"]').focus()
 await page.waitForTimeout(250)
 await page.screenshot({path:out+'/'+width+'-preview.png'})
 if(width===390||width===1440){
   const start=await page.locator('.tray-piece').last().boundingBox(),board=await page.locator('.board').boundingBox()
   await page.mouse.move(start.x+start.width/2,start.y+start.height/2);await page.mouse.down()
   await page.evaluate(()=>{window.sample=[];window.costs=[];window.addEventListener('pointermove',()=>{const t=performance.now();requestAnimationFrame(()=>costs.push(performance.now()-t))});function frame(t){sample.push(t);if(sample.length<400)requestAnimationFrame(frame)}requestAnimationFrame(frame)})
   for(let i=0;i<120;i++)await page.mouse.move(board.x+board.width*(.5+.32*Math.sin(i/9)),board.y+board.height*(.5+.32*Math.cos(i/11)))
   await page.keyboard.press('Escape');await page.mouse.up()
   console.log(width,await page.evaluate(()=>{const d=sample.slice(1).map((v,i)=>v-sample[i]);const p95=a=>[...a].sort((x,y)=>x-y)[Math.floor(a.length*.95)];return JSON.stringify({frames:d.length,fps:1000*d.length/(sample.at(-1)-sample[0]),p95:p95(d),slow:d.filter(v=>v>25).length,inputToNextFrameP95:p95(costs)})}))
 }
 if (width===390 || width===320) {
   const base = page.url();
   await page.evaluate(()=> {
     sessionStorage.stats='1';
     const key='blockgrid-progress-v2';
     const progress=JSON.parse(localStorage.getItem(key));
     if(!progress)return;
     Object.assign(progress.slots.classic,{over:true,leaderboardSubmitted:true,
       stats:{partial:false,startBest:2300,record:false,maxCombo:3,maxClear:2,perfects:1}});
     localStorage.setItem(key,JSON.stringify(progress));
   });
   await page.goto(base);
   await page.getByRole('dialog').waitFor();
   const stats=page.locator('.pr-stats-btn');
   if(await stats.count()){
     await stats.click();
     await page.waitForTimeout(300);
     await page.screenshot({path:out+'/'+width+'-stats.png'});
     await page.locator('.pr-actions .secondary-action').click();
     await page.waitForTimeout(300);
     await page.screenshot({path:out+'/'+width+'-home.png'});
   }
 }
 await page.close()
}
}finally{await browser.close();app.close()}
