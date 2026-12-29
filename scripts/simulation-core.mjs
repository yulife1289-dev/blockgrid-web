// Offline search only. A two-word occupancy mask accelerates candidate enumeration.
// Every committed turn still uses placeTurn and is checked against its outcome.
import { createGame, placeTurn, shapesForRule } from '../src/gameLogic.js';
const catalog=shapesForRule();
const bit=(r,c)=>1<<((r%4)*8+c);
const masks=new Map(catalog.map(shape=>{
  const list=[];
  for(let r=0;r<8;r++) for(let c=0;c<8;c++){
    let a=0,b=0,rows=0,cols=0,ok=true;
    for(const [dr,dc] of shape.offsets){
      const y=r+dr,x=c+dc;
      if(y>=8||x>=8){ok=false;break}
      if(y<4)a|=bit(y,x);else b|=bit(y,x);
      rows|=1<<y;cols|=1<<x;
    }
    if(ok)list.push({a,b,rows,cols,r,c});
  }
  return [shape.id,list];
}));
export function mask(board){
  let a=0,b=0;
  for(let i=0;i<64;i++) if(board[i]>=0){if(i<32)a|=1<<i;else b|=1<<(i-32)}
  return {a,b};
}
function count(v){
  v-=(v>>>1)&0x55555555;
  v=(v&0x33333333)+((v>>>2)&0x33333333);
  return (((v+(v>>>4))&0x0f0f0f0f)*0x01010101)>>>24;
}
export function project(state,m){
  const a=state.a|m.a,b=state.b|m.b;
  let ca=0,cb=0,lines=0;
  for(let bits=m.rows;bits;bits&=bits-1){
    const r=31-Math.clz32(bits&-bits),row=255<<((r%4)*8);
    if(r<4?(a&row)===row:(b&row)===row){
      if(r<4)ca|=row;else cb|=row;
      lines++;
    }
  }
  const both=a&b;
  const full=(both & (both>>>8) & (both>>>16) & (both>>>24)) & m.cols;
  const cc=full*0x01010101;
  return {a:a&~(ca|cc),b:b&~(cb|cc),lines:lines+count(full)};
}
export function legal(state,tray){
  const moves=[];
  for(const p of tray) for(const m of masks.get(p.shape.id)) {
    if(!(state.a&m.a)&&!(state.b&m.b))moves.push({p,m});
  }
  return moves;
}
export function solvable(state,tray,budget=4096){
  function dfs(s,left){
    if(!left.length)return true;
    for(const p of left){
      const rest=left.filter(q=>q!==p);
      for(const m of masks.get(p.shape.id)){
        if((s.a&m.a)||(s.b&m.b))continue;
        if(--budget<0)return null;
        const result=dfs(project(s,m),rest);
        if(result!==false)return result;
      }
    }
    return false;
  }
  return dfs(state,tray);
}
const occupied=s=>count(s.a)+count(s.b);
// Count adjacent free pairs to distinguish cohesive space at the same occupancy.
function space(s){
  const a=~s.a,b=~s.b;
  return (64-occupied(s))*128 + count(a&(a>>>1)&0x7f7f7f7f)+count(b&(b>>>1)&0x7f7f7f7f)
    +count(a&((a>>>8)|(b<<24)))+count(b&(b>>>8));
}
function rng(seed){
  let x=seed+1234567;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296};
}
function select(state,tray,moves,policy,random){
  if(policy==='random')return moves[Math.floor(random()*moves.length)];
  if(policy==='plan'){
    let beam=[{s:state,remaining:tray,first:null,lines:0}];
    for(let depth=0;depth<tray.length;depth++){
      const next=[];
      for(const node of beam){
        for(const move of depth?legal(node.s,node.remaining):moves){
          const s=project(node.s,move.m), lines=node.lines+s.lines;
          const rank=lines*10000+space(s)+random();
          if(next.length===4&&rank<=next[3].rank)continue;
          const item={s,remaining:node.remaining.filter(p=>p!==move.p),first:node.first||move,lines,rank};
          let at=0;
          while(at<next.length&&next[at].rank>rank)at++;
          next.splice(at,0,item);
          if(next.length>4)next.pop();
        }
      }
      if(!next.length)break;
      beam=next;
    }
    return beam[0].first;
  }
  let high=-1,best;
  for(const move of moves){
    const s=project(state,move.m);
    const rank=(policy==='clear'?s.lines:space(s))+random();
    if(rank>high){best=move;high=rank}
  }
  return best;
}
const band=n=>n<16?0:n<32?1:n<45?2:n<55?3:4;
export const labels=['0–<25%','25–<50%','50–<70%','70–<85%','85–100%'];
export const policies=['random','clear','space','plan'];
const bucket=()=>({turns:0,legal:0,racks:0,blocked:0,solved:0,unknown:0,clears:0,terminal:0,high:0,recovered:0});
export function simulate(version,policy,games,firstSeed=0,limit=2000){
  const bands=labels.map(bucket), shapes=Object.fromEntries(catalog.map(s=>[s.id,0]));
  const totals=bucket(), scores=[], first=[], maxCombos={},combos={};
  let moves=0,noClear=0,capped=0,finalOccupied=0,maxSum=0,comboSum=0,clearCount=0;
  for(let seed=firstSeed;seed<firstSeed+games;seed++){
    const random=rng(seed);
    let g=createGame('classic',{ruleVersion:version,seedKey:'premium-v1/'+seed});
    let s=mask(g.board),maxCombo=0,firstMove=0,high=[];
    for(;;){
      const n=occupied(s),stats=bands[band(n)];
      const actions=legal(s,g.tray);
      if(g.tray.length===3){
        stats.racks++;
        for(const p of g.tray)shapes[p.shape.id]++;
        if(!actions.length)stats.blocked++;
        const solved=solvable(s,g.tray);
        if(solved===null)stats.unknown++;
        else if(solved)stats.solved++;
      }
      if(g.over||g.moves>=limit){
        if(!g.over)capped++;
        else {finalOccupied+=n;stats.terminal++}
        break;
      }
      if(n>=45){stats.high++;high.push({until:g.moves+3,stats})}
      stats.legal+=actions.length;stats.turns++;
      const {p,m}=select(s,g.tray,actions,policy,random);
      const result=placeTurn(g,p,m.r,m.c);
      const forecast=project(s,m);
      g=result.game;
      s=mask(g.board);
      if(forecast.a!==s.a||forecast.b!==s.b||result.linesCleared!==forecast.lines)throw Error('engine mismatch: '+seed);
      if(occupied(s)<32){
        for(const item of high)item.stats.recovered++;
        high=[];
      } else high=high.filter(item=>item.until>g.moves);
      if(result.linesCleared){
        if(!firstMove)firstMove=g.moves;
        stats.clears+=result.linesCleared;
        maxCombo=Math.max(maxCombo,g.combo);
        combos[g.combo]=(combos[g.combo]||0)+1;
        comboSum+=g.combo;clearCount++;
      }
    }
    maxCombos[maxCombo]=(maxCombos[maxCombo]||0)+1;
    moves+=g.moves;scores.push(g.score);maxSum+=maxCombo;
    if(firstMove)first.push(firstMove);else noClear++;
  }
  for(const b of bands)for(const k of Object.keys(b))totals[k]+=b[k];
  const avg=arr=>arr.length?arr.reduce((a,b)=>a+b,0)/arr.length:null;
  scores.sort((a,b)=>a-b);
  return {version,policy,games,firstSeed,limit,capped,mean:avg(scores),median:(scores[(games-1)>>1]+scores[games>>1])/2,
    moves:moves/games,firstClear:avg(first),noClear,avgCombo:clearCount?comboSum/clearCount:null,avgMax:maxSum/games,combos,maxCombos,
    terminalOccupancy:totals.terminal?finalOccupied/64/totals.terminal:null,totals,bands,shapes};
}
