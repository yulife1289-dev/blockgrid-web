import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { writeFile, mkdir } from 'node:fs/promises';
import { labels, policies, simulate } from './simulation-core.mjs';

const names = { random:'隨機合法落點', clear:'優先消線', space:'最大剩餘空間', plan:'三塊規劃' };
const fmt = n => n == null ? '—' : n.toFixed(2);
const pct = (a,b=1) => b && a!=null ? fmt(100*a/b)+'%' : '—';
function report(rows) {
  const games=rows.reduce((sum,r)=>sum+r.games,0);
  const lines = [
    '# BlockGrid 經典模式離線模擬','',
    '共 '+games+' 場，兩版及四策略均分。每組使用相同種子 premium-v1/0 至 premium-v1/'+(rows[0].games-1)+'。只使用 standard27。所有落子都經正式引擎確認，這些結果無法推論真人留存。','',
    '|策略|版本|均分|中位分|平均手數|首消手數|未消線局數|消線時平均連擊|每局最高連擊均值|終盤占用|截尾|',
    '|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
    ...rows.map(r=>['',names[r.policy],r.version,fmt(r.mean),r.median,fmt(r.moves),fmt(r.firstClear),r.noClear,fmt(r.avgCombo),fmt(r.avgMax),pct(r.terminalOccupancy),r.capped,''].join('|')),
    '','首消平均只計有消線的局。每局最多 2,000 手，截尾局只計已觀察的分數與手數，不納入終盤占用率。','',
    '同分時使用獨立的固定亂數。空間策略先比較剩餘空格，再比較水平及垂直相鄰空格對數。三塊規劃以現有手牌為限，每層保留四條路徑，優先放完、消線數、剩餘空間。','',
    '每手以落子前占用率分組。發牌時另外用最多 4,096 個合法搜尋節點判斷整手可解性，未知排除於可解率分母。高占用恢復指從至少 70% 占用的落子機會起，三手內降到 50% 以下。各機會可重疊。','',
    '|策略|版本|占用區間|手數|平均合法落點|發牌次數|整手立即無法放置|整手可解率|未知|高占用恢復率|',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|',
  ];
  for(const r of rows)for(const [i,b] of [...r.bands,r.totals].entries()){
    lines.push(['',names[r.policy],r.version,labels[i]||'全部',b.turns,fmt(b.turns?b.legal/b.turns:null),b.racks,pct(b.blocked,b.racks),pct(b.solved,b.racks-b.unknown),b.unknown,pct(b.recovered,b.high),''].join('|'));
  }
  lines.push('','## 每局最高連擊次數分布','','|策略|版本|0|1|2|3|4|5–9|10+|','|---|---|---:|---:|---:|---:|---:|---:|---:|');
  for(const r of rows){
    const bins=Array(7).fill(0);
    for(const [v,n] of Object.entries(r.maxCombos))bins[v>=10?6:Math.min(5,+v)]+=n;
    lines.push(['',names[r.policy],r.version,...bins,''].join('|'));
  }
  lines.push('','## 發牌頻率','','|形狀|'+rows.map(r=>names[r.policy]+' '+r.version).join('|')+'|','|---|'+'---:|'.repeat(rows.length));
  for(const key of Object.keys(rows[0].shapes))lines.push('|'+key+'|'+rows.map(r=>pct(r.shapes[key],3*r.totals.racks)).join('|')+'|');
  lines.push('','原始 JSON 包含逐級連擊次數、每局最高連擊分布、各區間統計與 27 種形狀次數。');
  return lines.join('\n')+'\n';
}

if (!isMainThread) parentPort.postMessage(simulate(...workerData));
else {
  const n=Number(process.argv[2]||2500), output=process.argv[3]||'docs/simulation';
  if(!Number.isSafeInteger(n)||n<1||n>100000) throw Error('Games per group must be in 1..100000');
  const jobs=policies.flatMap(p=>['v1','v2'].map(v=>[v,p,n]));
  const rows=await Promise.all(jobs.map(args=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:args});
    worker.once('message',row=>{ console.log(row.policy,row.version,row.games,row.mean,row.capped);resolve(row) });
    worker.once('error',reject);
    worker.once('exit',code=>{if(code)reject(Error('Simulation exited '+code))});
  })));
  await mkdir(output,{recursive:true});
  await writeFile(output+'/results.json',JSON.stringify(rows,null,2)+'\n');
  await writeFile(output+'/report.md',report(rows));
}
