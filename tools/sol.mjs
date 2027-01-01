#!/usr/bin/env node
/* 바이낸스 선물이 있는 솔라나 코인의 거래소 이동을 몇 시간마다 모아요. GitHub Actions(.github/workflows/sol.yml)가 돌리고, 결과는 data-sol 가지에 올라가요.
   솔라나 공개 노드가 최근 것만 줘서(2026-12-26에 27시간, 2027-01-01에 14.7시간) 사이트 혼자서는 하루치를 다 볼 수 없어요. 여기서 모아 두면 사이트는 그 뒤의 것만 노드에서 받아 이어요.
   지갑 목록과 이동을 읽는 법은 사이트와 같은 코드(cexw.js)를 써요. 키나 비밀 값은 쓰지 않아요.

   쓰는 법: node tools/sol.mjs 결과폴더           결과폴더에 지난번 결과가 있으면 그 뒤의 것만 이어서 모아요
           node tools/sol.mjs 결과폴더 look      모을 때가 됐으면 그 까닭을 한 줄 찍고, 아니면 아무것도 찍지 않아요
           ONLY=TRUMP,WIF node tools/sol.mjs 결과폴더   그 코인만 (시험할 때)

   결과. 올릴 때마다 저장소가 커지니(깃허브는 지난 파일을 지우지 않아요) 꼭 쓰는 것만 짧게 적어요
   - sol/<코인 주소 앞 8자>.json
     {v 1, b 코인, m 코인 주소, t 여기까지 읽음(초), f 여기부터 있음(초), g [[못 본 처음, 끝]…],
      a 이 코인의 계좌가 있는 거래소 지갑, n 계좌가 없는 지갑 (지갑 주소 앞 5자씩, 빈칸으로 이음), e 계좌가 새로 생겼는지 본 때(초),
      x [[앞 이동과의 시간 차이(초), 준 쪽, 받은 쪽(모르면 빈 글자), 양(가장 작은 단위), 거래 번호(큰 이동만)]…] 최근 26시간. 주소는 앞 8자만, 큰 이동은 전부.
        주소를 따로 모아 번호로 적지 않아요. 번호는 올릴 때마다 바뀌지만 이렇게 두면 지난번과 겹치는 시간이 글자까지 같아서 저장소가 훨씬 덜 커져요 (재 보니 4분의 1쯤),
      h [첫 시간(1970년부터 센 번호), 들어옴, 나감, 들어옴, 나감, …] 시간마다 거래소로 들어오고 나간 코인 개수, 8일 치. 못 본 시간은 null,
      y [첫날(1970년부터 센 번호), 들어옴, 나감, …] 하루씩, 2년 치. 하루는 UTC 기준(한국 시간 아침 9시부터)}
   - coins.json {t 다 모은 때(초), w 그때 노드가 주던 기간(시간), ct 코인 목록을 고친 때, c [[코인, 코인 주소]…]}. 목록은 tools/sol-coins.json에서 시작해서 일주일에 한 번 CoinGecko와 바이낸스 선물 목록으로 새로 만들어요 */
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const HERE=path.dirname(fileURLToPath(import.meta.url)),[,,OUT,CMD]=process.argv,ONLY=(process.env.ONLY||'').split(',').filter(Boolean);
if(!OUT){console.error('쓰는 법: node tools/sol.mjs 결과폴더');process.exit(2)}
const NODE=process.env.SOL_NODE||'https://solana-rpc.publicnode.com',CG='https://api.coingecko.com/api/v3/',BN='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision';
/* KEEP 이동을 두는 기간(초), EVERY 모으는 간격, LAG 노드가 아직 다 보여 주지 않을 수 있는 맨 끝, HOURS·DAYS 시간별·날별 합을 두는 기간, TOP 거래 번호를 적는 큰 이동 [거래소 밖과 오간 것, 거래소끼리], NEWTOP 새로 모은 것에서 더 적는 수, QUIET 새 이동이 이보다 적을 것 같은 코인은 건너뛰기, BUDGET 이 시간이 지나면 남은 코인은 다음에 */
const KEEP=26*3600,EVERY=3.4*3600,LAG=120,HOURS=192,DAYS=730,TOP=[16,6],NEWTOP=[5,2],QUIET=15,MOST=8000,BUDGET=60*6e4,T0=Date.now();
const nap=ms=>new Promise(r=>setTimeout(r,ms)),sec=()=>Math.floor(Date.now()/1e3),r4=v=>+v.toPrecision(4),k5=a=>a.slice(0,5);
const read=f=>{try{return JSON.parse(fs.readFileSync(path.join(OUT,f),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}},write=(f,o)=>fs.writeFileSync(path.join(OUT,f),JSON.stringify(o));
const fileOf=m=>`sol/${m.slice(0,8)}.json`;

/* ---- 노드에 묻기: 처음 300번은 바로, 그 뒤로는 1초에 8번. 묶어 보내면 하나씩 세요 (사이트의 rpcAt과 같은 모양) ---- */
const ST={n:0,lim:0};let tok=300,at=Date.now(),id=0;
async function slot(use,back){const now=Date.now();tok=Math.min(300,tok+(now-at)/1e3*8);at=now;if(back)tok=Math.min(tok,-back*8);else tok-=use;if(tok<0)await nap(-tok/8*1e3)}
async function rpc(m,p,use){const L=Array.isArray(m)?m:[[m,p]],Q=L.map(([method,params])=>({jsonrpc:'2.0',id:++id,method,params}));
  for(let n=0;;n++){await slot(use||L.length);ST.n+=use||L.length;let lim=false;
    try{const r=await fetch(NODE,{method:'POST',signal:AbortSignal.timeout(3e4),headers:{'content-type':'application/json'},body:JSON.stringify(m===L?Q:Q[0])});lim=r.status===429;if(!r.ok)throw new Error('HTTP '+r.status);
      const d=[].concat(await r.json()),er=d.find(x=>x.error);if(er){lim=/rate limit|too many/i.test(er.error.message);throw Object.assign(new Error(er.error.message),{stop:!lim})}
      const by=new Map(d.map(x=>[x.id,x.result])),R=Q.map(x=>by.get(x.id));if(R.includes(undefined))throw new Error('답이 모자라요');return m===L?R:R[0]}
    catch(e){if(e.stop||n>=6)throw e;if(lim){ST.lim++;await slot(0,4+2*n)}else await nap(1500*(n+1))}}}

/* ---- 사이트의 코드 불러오기. 브라우저에 있는 것 중 쓰는 것만 흉내 내요 ---- */
const PREV={};
Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){}},configurable:true});
globalThis.window=globalThis;globalThis.OD={rpcAt:()=>rpc,solFile:async k=>PREV[k]||null};
(0,eval)(fs.readFileSync(path.join(HERE,'../cexw.js'),'utf8'));
const CX=globalThis.OD.CEX;

/* ---- 코인 목록: 바이낸스 선물에 있고 CoinGecko에 솔라나 주소가 있는 코인. 심볼이 같은 다른 코인이 끼어도 사이트는 코인 주소로 찾으니, 괜히 읽는 것 말고는 탈이 없어요. 스테이블코인과 SOL은 이동이 너무 많아서 빼요.
   AL 바이낸스에서 이름이 다른 코인(RAYSOL은 RAY). 사이트의 목록(common.js의 CGSYM)을 그대로 읽어요 ---- */
const AL=Function('return '+(fs.readFileSync(path.join(HERE,'../common.js'),'utf8').match(/const CGSYM=(\{[^}]*\});/)||[,'{}'])[1])();
const NOT=/USD|EUR|^(DAI|FRAX|GHO|SOL)$/;
async function coins(){const get=async(u,ms,o)=>{for(let n=0;;n++)try{const r=await fetch(u,{...o,signal:AbortSignal.timeout(6e4)});if(!r.ok&&r.status!==404)throw new Error('HTTP '+r.status);return r}catch(e){if(n>=3)throw e;await nap(ms)}},cg=async q=>(await get(CG+q,3e4)).json();
  const F=new Map(),day=new Date(Date.now()-3*864e5).toISOString().slice(0,10);
  for(let mark='';;){const x=await(await get(`${BN}?prefix=data/futures/um/daily/klines/&delimiter=/&marker=${mark}`,3e3)).text();for(const [,s] of x.matchAll(/<Prefix>data\/futures\/um\/daily\/klines\/([A-Z0-9]+USDT)\/<\/Prefix>/g)){const n=s.match(/^(?:1000000|10000|1000|1M)?([A-Z0-9]+?)USDT$/)[1],b=AL[n]||n;(F.get(b)||F.set(b,[]).get(b)).push(s)}
    if(!x.includes('<IsTruncated>true'))break;mark=x.match(/<NextMarker>([^<]*)/)[1]}
  const top=[];for(let p=1;p<=6;p++){top.push(...await cg(`coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page=${p}`));await nap(15e3)}
  const by=new Map((await cg('coins/list?include_platform=true')).map(x=>[x.id,x.platforms])),L=[];if(F.size<300||top.length<1000)throw new Error('목록이 너무 짧아요');
  for(const x of top){const b=String(x.symbol).toUpperCase(),m=(CX.chainsOf(by.get(x.id)).find(c=>c[0]==='sol')||[])[1];if(!m||!F.has(b)||NOT.test(b)||L.some(y=>y[1]===m))continue;
    /* 거래가 끝난 선물은 빼요 (사흘 전 가격 파일이 없으면) */
    let on=false;for(const s of F.get(b))on=on||(await get(`${BN}/data/futures/um/daily/klines/${s}/1h/${s}-1h-${day}.zip`,3e3,{method:'HEAD'})).ok;if(on)L.push([b,m])}
  return L}

/* ---- 코인 하나 ---- */
let WIN=0,win=0;/* 노드가 주는 기간(시간): 이번에 본 것, 지난번에 본 것 */
async function one(b,m){const p=read(fileOf(m)),now=sec(),t1=now-LAG,t0=t1-KEEP,look=!p||now-p.e>12*3600;
  /* 이동이 적은 코인(그사이 새 이동이 15건이 안 될 것 같은 코인)은 한 번씩 건너뛰어요. 그사이의 것은 사이트가 노드에서 받으니 빠지지 않아요. 깃허브가 예약을 늦게 시작해도 노드가 주는 기간을 넘기지 않게 두 번 잇달아 건너뛰지는 않아요 */
  if(!look&&now-p.t<Math.min(8,(WIN||win)/3)*3600&&p.x.length/Math.max(3600,p.t-p.f)*(now-p.t)<QUIET)return null;
  /* 없던 계좌가 생겼는지는 12시간마다 다시 봐요. 새로 생긴 계좌는 노드가 주는 만큼 처음부터 읽혀요 */
  PREV[m.slice(0,8)]=p&&look?{...p,n:''}:p;const S=await CX.scan('sol',[m],t0,t1),dec=await CX.decOf('sol',m);if(!S.own)throw new Error('토큰이 아니에요');
  const on=p&&p.t>=t0,was=on?p.t:S.from;let t=t1;const g=on?p.g.filter(x=>x[1]>t0):[],f=on?Math.max(t0,p.f):S.from;WIN=Math.max(WIN,(now-S.from)/3600);
  if(on&&S.from>p.t+1)g.push([p.t,S.from]);/* 그사이를 노드가 더는 주지 않거나 이동이 너무 많을 때 */
  /* 내용을 못 받은 거래가 있으면 그 앞까지만 읽은 것으로 하고 다음에 다시 해요. 다음에도 같은 데서 막히면 그 순간만 못 본 것으로 두고 넘어가요 */
  if(S.bad.length){const q=Math.min(...S.bad)-1;if(q>was)t=q;else g.push(...[...new Set(S.bad)].map(x=>[x-1,x+1]))}
  let L=S.L.filter(l=>l.ts>=f&&l.ts<=t),from=f;
  /* 다 더해도 옮긴 양의 1천만분의 1이 안 되는 먼지는 빼요. PUMP는 이동의 넷 중 셋이 한 곳에서 거래소 지갑마다 0.1개쯤씩 뿌린 것이었어요 (2027-01-01) */
  {const V=[...L].sort((x,y)=>x.v-y.v),all=V.reduce((n,l)=>n+l.v,0),D=new Set();for(let q=0,k=0;k<V.length&&(q+=V[k].v)<all*1e-7;k++)D.add(V[k]);L=L.filter(l=>!D.has(l))}
  if(L.length>MOST){L=L.slice(-MOST);from=L[0].ts}
  /* 시간마다 더하기. 오래된 시간은 앞뒤를 다 보고 센 지난번 값을 그대로 둬요 */
  const Z=CX.zero();CX.tally(Z,{L,ex:S.ex},'sol',m,dec,from,t);const H=new Map(),h1=Math.floor((t+1)/3600),hole=h=>g.some(([x,y])=>x<h*3600+3600&&y>h*3600);
  for(let k=1;p&&p.h&&k<p.h.length;k+=2)H.set(p.h[0]+(k-1)/2,p.h[k]==null?null:[p.h[k],p.h[k+1]]);
  for(let h=Math.ceil(from/3600);h<h1;h++)if(!(H.get(h)&&h<h1-20)){if(!hole(h))H.set(h,(Z.h[h]||[0,0]).map(r4));else if(!H.has(h))H.set(h,null)}
  const row=(M,a,z)=>{const R=[a];for(let k=a;k<z;k++)R.push(...(M.get(k)||[null,null]));return R},h0=Math.max(h1-HOURS,Math.min(h1,...H.keys()));
  const Y=new Map();for(let k=1;p&&p.y&&k<p.y.length;k+=2)Y.set(p.y[0]+(k-1)/2,p.y[k]==null?null:[p.y[k],p.y[k+1]]);
  for(let d=Math.ceil(h0/24);(d+1)*24<=h1;d++){const q=Array.from({length:24},(_,i)=>H.get(d*24+i));if(q.every(Boolean))Y.set(d,[0,1].map(j=>r4(q.reduce((s,x)=>s+x[j],0))))}
  const d1=Math.floor(h1/24),y=Y.size?row(Y,Math.max(d1-DAYS,Math.min(...Y.keys())),d1):undefined;
  /* 이름만 아는 지갑(SC)은 이동에 나오는 동안만 이어서 읽어요 */
  const use=new Set([...S.own,...L.flatMap(l=>[l.f,l.t])]),acc=j=>[...S.acc].filter(([o,v])=>v===j&&use.has(o)).map(([o])=>k5(o)).join(' ');
  /* 거래 번호와 온전한 주소는 화면의 '큰 이동'에 나올 만한 것만 (거래소 밖과 오간 것과 거래소끼리 옮긴 것을 따로 골라요. 나중에 큰 것들이 빠지면 올라올 수 있게 새로 모은 것에서도 몇 개씩) */
  const big=new Set(),dep=CX.deps(L,S.ex,m),B=L.filter(l=>l.tx&&S.ex.get(l.f)!==S.ex.get(l.t)).sort((x,y)=>y.v-x.v);for(const j of[0,1]){const q=B.filter(l=>{const e=S.ex.get(l.f),z=S.ex.get(l.t)||dep.get(l.t);return(e&&z&&e!==z?1:0)===j});for(const l of[...q.slice(0,TOP[j]),...q.filter(l=>l.ts>was).slice(0,NEWTOP[j])])big.add(l)}
  let c=from;const x=L.map(l=>{const B=big.has(l),q=[l.ts-c,...[l.f,l.t].map(a=>B?a:a.slice(0,8)),Math.round(l.v)];c=l.ts;if(B)q.push(l.tx);return q});
  write(fileOf(m),{v:1,b,m,t,f:from,g,a:acc(1),n:acc(0),e:look?now:p.e,x,h:row(H,h0,h1),...(y?{y}:{})});
  return[acc(1).split(' ').filter(Boolean).length,S.n,L.length,((t-from)/3600).toFixed(1)+'시간'+(g.length?` 빠진 곳 ${g.length}`:'')+(t<t1?' 못 받은 거래가 있어 그 앞까지만':'')]}

async function main(){fs.mkdirSync(path.join(OUT,'sol'),{recursive:true});const meta=read('coins.json');
  if(CMD==='look'){const d=meta?sec()-meta.t:0;if(!meta||!meta.t)console.log('아직 다 모으지 못함');else if(d>=Math.min(EVERY,(meta.w||24)*900))console.log(`지난번에 모은 지 ${(d/3600).toFixed(1)}시간`);return}
  let C=meta?meta.c:[],ct=meta?meta.ct:0;if(!ct)for(const q of JSON.parse(fs.readFileSync(path.join(HERE,'sol-coins.json'),'utf8')))if(!C.some(x=>x[1]===q[1]))C.push(q);
  if(!ONLY.length&&sec()-ct>7*86400-3600)try{C=await coins();ct=sec();write('coins.json',{t:meta?meta.t:0,w:meta?meta.w:0,ct,c:C})}catch(e){console.log('코인 목록은 그대로 써요:',e.message)}
  win=meta&&meta.w||0;
  /* 오래 못 읽은 코인부터. 시간이 다 되면 나머지는 다음에 */
  const age=m=>(read(fileOf(m))||{t:0}).t,Q=C.filter(x=>!ONLY.length||ONLY.includes(x[0])).map(x=>[...x,age(x[1])]).sort((a,b)=>a[2]-b[2]);let ok=0,bad=0,late=0,same=0,tx=0;
  for(const [b,m] of Q){if(Date.now()-T0>BUDGET){late++;continue}const s=Date.now();
    try{const r=await one(b,m);if(!r){same++;continue}ok++;tx+=r[1];console.log(b.padEnd(10),`계좌 ${r[0]}`,`새 거래 ${r[1]}`,`이동 ${r[2]}`,r[3],((Date.now()-s)/1e3).toFixed(1)+'초')}
    catch(e){bad++;console.log(b.padEnd(10),'못 모았어요:',e.message);if(bad>20&&!ok)break}}
  console.log(`모은 코인 ${ok}개, 이동이 적어 건너뛴 것 ${same}개, 못 모은 것 ${bad}개, 다음으로 미룬 것 ${late}개, 새 거래 ${tx}건, 노드에 ${ST.n}번 (막힘 ${ST.lim}), 노드가 주는 기간 ${WIN.toFixed(1)}시간, ${((Date.now()-T0)/6e4).toFixed(1)}분`);
  if(bad&&!ok)process.exit(1);
  /* 못 모은 코인이 많으면 모은 때를 그대로 둬요. 그러면 한 시간 뒤에 남은 것부터 다시 해요 */
  if(!ONLY.length)write('coins.json',{t:bad+late>ok/4?(meta?meta.t:0):sec(),w:+(WIN||win).toFixed(1),ct,c:C})}
await main();
