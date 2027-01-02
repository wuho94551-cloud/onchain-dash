/* 20개 코인 신호: TradingView 지표 '통합 타점 v6.1'과 '통합 스캐너 v2'의 규칙을 그대로 옮김. 화면은 top20.html.
   위쪽은 계산만(node에서도 돌아요), 아래쪽은 시세를 받아요 */
const TOP20=(()=>{
const H=36e5,H4=4*H,DAY=24*H;
/* 2026년 바이낸스 선물 거래대금 순위(코인만, 주식·금 토큰과 한철 급등 코인은 뺌). 시험도 지난해 순위로 고른 20개를 그다음 해에 쓴 것이라, 해마다 1월에 지난해 순위로 바꿔요 */
const COINS='BTC ETH SOL ZEC XRP HYPE DOGE BNB 1000PEPE NEAR SUI ADA WLD ENA TAO LINK UNI AVAX PUMP TRUMP'.split(' ');
const T0=Date.UTC(2027,0,1,15);/* 성적표 시작: 한국 시각 2027-01-02 0시 */
const W0=Date.UTC(2026,10,1);/* 계산 시작(0시 UTC). 30일 수익률과 평균 폭이 자리 잡으려면 T0보다 두 달쯤 앞이어야 해요 */
const R={N:48,K1:3,K2:12,DEP:.5,HMIN:1,HMAX:[0,15,8],BUF:.25,AMIN:.05,VOL:1.5,NEAR:1.5,ATRK:2,TP2:3,MAXB:144,FEE:.0011,
  LO:-.25,HI:.5,WIN:[12*H,24*H,6*H],/* 늦게 봐도 들어갈 수 있는 자리와 시간: 추세돌파 12시간, 4시간봉 24시간, 1시간봉 6시간 */
  STAR:4};/* ★: 24시간 안에 같은 방향 신호가 난 코인이 자기까지 4개 이상 */
const dayNo=t=>Math.floor(t/DAY),week=t=>{const d=new Date(t).getUTCDay();return d>0&&d<6};
/* 1시간 봉을 4시간·하루로 모아요. 마지막 묶음은 아직 안 끝난 것이에요 */
function group(K,ms){const G=[];let g=null;for(const b of K){const t=Math.floor(b.t/ms)*ms;if(g&&g.t===t){if(b.h>g.h)g.h=b.h;if(b.l<g.l)g.l=b.l;g.c=b.c;g.v+=b.v}else G.push(g={t,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v})}return G}
const trs=B=>B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-B[i-1].c),Math.abs(b.l-B[i-1].c)):b.h-b.l);
/* ATR14 (TradingView와 같은 방법: 처음 14개 평균에서 시작) */
function atr(B){const T=trs(B),A=[];let s=0;for(let i=0;i<B.length;i++){if(i<14){s+=T[i];A.push(i===13?s/14:NaN)}else A.push((A[i-1]*13+T[i])/14)}return A}
/* 박스(앞 48봉의 고가·저가)를 벗어났다가 3봉 안에 되찾고, 12봉쯤 안에 다시 벗어나 마감하면 신호. d 1은 위(롱), −1은 아래(숏). m은 끝난 봉 수.
   S: 신호가 난 봉 → 손절 기준이 되는 그 사이 극값. line: 지금 되찾은 상태면 이 값 너머로 마감할 때 신호, last: 그럴 수 있는 마지막 봉 */
function box(B,m,d,hmax){const S=new Map();let p=0,t=0,b=0,x=0,y=0,i0=0,r0=0;
  for(let i=R.N;i<m;i++){let top=-Infinity,bot=Infinity;for(let k=i-R.N;k<i;k++){if(B[k].h>top)top=B[k].h;if(B[k].l<bot)bot=B[k].l}
    const q=B[i],o=d>0?q.h:q.l,n=d>0?q.l:q.h,hp=(top-bot)/bot*100,e=d>0?top:bot;let hit=false;
    if(p===1){x=d>0?Math.max(x,o):Math.min(x,o);y=d>0?Math.min(y,n):Math.max(y,n);
      if((x-t)*d>R.DEP*Math.abs(t-b)||i-i0>=R.K1)p=0;else if((q.c-t)*d<0){p=2;r0=i}}
    else if(p===2){y=d>0?Math.min(y,n):Math.max(y,n);
      if((q.c-x)*d>0){S.set(i,y);p=0;hit=true}else if(i-r0>R.K2||(q.c-b)*d<0)p=0}
    if(!p&&!hit&&hp>=R.HMIN&&hp<=hmax&&(o-e)*d>0&&(o-e)*d<=R.DEP*(top-bot)){p=1;t=e;b=d>0?bot:top;x=o;y=n;i0=i;if((q.c-e)*d<0){p=2;r0=i}}}
  return{S,line:p===2?x:null,last:r0+R.K2+1}}
/* 일봉마다: 20일 최고·최저, 10일 최저, 30일 수익률, 추세돌파 신호와 정리. up은 비트코인이 100일 평균 위에서 마감한 날 */
function days(D,up){const T=trs(D);return D.map((b,i)=>{const mx=(a,z)=>{let v=-Infinity;for(let k=a;k<z;k++)if(D[k].h>v)v=D[k].h;return v},mn=(a,z)=>{let v=Infinity;for(let k=a;k<z;k++)if(D[k].l<v)v=D[k].l;return v};
  let a=NaN;if(i>=19){a=0;for(let k=i-19;k<=i;k++)a+=T[k];a/=20}
  return{hi:i>=19?mx(i-19,i+1):NaN,lo:i>=19?mn(i-19,i+1):NaN,lo10:i>=9?mn(i-9,i+1):NaN,r30:i>=30?b.c/D[i-30].c-1:NaN,a,
    sig:i>=20&&b.c>mx(i-20,i)&&up.has(dayNo(b.t)),out:i>=10&&b.c<mn(i-10,i)}})}
/* 코인 하나. K: 1시간 봉(마지막은 아직 안 끝난 봉일 수 있어요), nc: 끝난 봉 수.
   한 봉마다: ① 하루가 바뀌면 추세돌파 정리와 진입 ② 4시간봉 진입 ③ 1시간봉 진입 ④ 손절(먼저) → 1배에서 절반 익절하고 손절을 진입가로 → 3배에서 나머지 → 기한.
   자리는 추세돌파, 4시간, 1시간, 약한 신호 하나씩이고, 반대 방향을 들고 있으면 건너뛰어요 */
function calc(K,nc,up){const n=K.length,F=group(K,H4),D=group(K,DAY),X=days(D,up),di=new Map(D.map((b,i)=>[dayNo(b.t),i])),at=new Map(K.map((b,i)=>[b.t,i]));
  const sig=[null,new Map(),new Map()],ready=[],prev=t=>{const i=di.get(dayNo(t)-1);return i==null?null:X[i]};
  const scan=(B,m,k,d)=>{const ms=k===1?H4:H,A=atr(B),Z=box(B,m,d,R.HMAX[k]);
    for(const[i,y]of Z.S){const b=B[i],j=at.get(b.t+ms),q=prev(b.t);if(j==null||!q||i<20)continue;let v=0;for(let u=i-20;u<i;u++)v+=B[u].v;v/=20;
      if(A[i]/b.c*100>=R.AMIN&&q.r30*d>0&&week(b.t+ms)&&v>0&&b.v>=R.VOL*v)sig[k].set(j,{d,s:y-d*R.BUF*A[i]})}
    /* 준비 중: 남은 봉 가운데 평일에 끝나는 것이 있을 때만 */
    if(Z.line!=null){let ok=false;for(let i=m;i<=Z.last;i++)if(week(B[m-1].t+(i-m+2)*ms))ok=true;if(ok)ready.push({k,d,line:Z.line})}};
  const f4=F.length-1,h1=n>nc?nc:n-1;/* 다음 봉이 온 것만 끝난 봉 */
  scan(F,f4,1,1);scan(F,f4,1,-1);scan(K,h1,2,-1);
  const on=[null,null,null,null],L=[];let held=false;
  const open=(q,k,g,d,b,s)=>{const rk=(b.o-s)*d,o={k,g,d,t:b.t,e:b.o,s0:s,s,rk,t1:b.o+d*rk,t2:k?b.o+d*R.TP2*rk:null,end:k?b.t+R.MAXB*(k===1?H4:H):null,rl:0,tk:null,x:0,tx:null,R:null};on[q]=o;L.push(o)};
  const res=(o,p)=>o.rl+(o.tk?.5:1)*(p-o.e)*o.d/o.rk-R.FEE*o.e/o.rk,close=(q,x,p,t)=>{const o=on[q];o.x=x;o.tx=t;o.R=res(o,p);on[q]=null};
  for(let j=0;j<n;j++){const b=K[j],y=prev(b.t);
    if(j&&dayNo(K[j-1].t)!==dayNo(b.t)){const was=held;
      if(y&&dayNo(K[j-1].t)===dayNo(b.t)-1){if(on[0]){if(y.out)close(0,5,b.o,b.t)}else if(y.sig&&!was&&y.a>0)open(0,0,true,1,b,b.o-R.ATRK*y.a)}
      held=!!on[0]}
    for(const k of[1,2]){const z=sig[k].get(j);if(!z)continue;const rk=(b.o-z.s)*z.d;if(!(rk>0))continue;
      /* 강한 신호: 어제까지 20일 최저가(숏)·최고가(롱)가 손절 폭의 1.5배보다 가까움 */
      const g=((z.d<0?y.lo:y.hi)-b.o)*z.d<R.NEAR*rk,q=g?k:3;if(on[q]||[0,1,2].some(w=>w!==q&&on[w]&&on[w].d!==z.d))continue;open(q,k,g,z.d,b,z.s)}
    for(let q=0;q<4;q++){const o=on[q];if(!o)continue;const d=o.d,bad=d>0?b.l:b.h,good=d>0?b.h:b.l,far=(a,z)=>d>0?Math.max(a,z):Math.min(a,z),near=(a,z)=>d>0?Math.min(a,z):Math.max(a,z);
      if((bad-o.s)*d<=0){close(q,o.tk?2:1,near(o.s,b.o),b.t+H);continue}
      if(!o.tk&&(good-o.t1)*d>=0){o.rl=.5*(far(o.t1,b.o)-o.e)*d/o.rk;o.tk=b.t;o.s=o.e}
      if(o.k&&o.tk&&(good-o.t2)*d>=0)close(q,3,far(o.t2,b.o),b.t+H);
      else if(o.k&&j<nc&&b.t+H>=o.end)close(q,4,b.c,b.t+H)}}
  /* 열려 있는 것은 지금 가격으로 */
  const z=K[n-1],yd=prev(z.t);for(const o of L)if(!o.x)o.R=res(o,z.c);
  const r3=yd?yd.r30:NaN,shortOk=r3<0&&!on[0]&&!(on[1]&&on[1].d>0);
  return{L,px:z.c,now:z.t,r30:r3,lo10:yd?yd.lo10:NaN,ready:ready.filter(w=>w.d<0?shortOk&&!on[w.k]:r3>0&&!on[1]&&!on[2])}}
/* 비트코인 일봉(끝난 것만) → 100일 평균 위에서 마감한 날 */
function btcUp(D){const S=new Set();let s=0;D.forEach((b,i)=>{s+=b.c;if(i>=100)s-=D[i-100].c;if(i>=99&&b.c>s/100)S.add(dayNo(b.t))});return S}
/* 코인을 모두 합쳐요: 함께 신호가 난 코인 수(n)와 ★. 끝난 것은 신호가 난 순간까지, 열려 있는 것은 들어갈 수 있는 시간 안에 따라 나온 코인까지 세요 */
function merge(C){const A=[];for(const c of C)for(const o of c.L)A.push({...o,b:c.b,i:c.i,px:c.px,lo10:c.lo10});
  const G=A.filter(o=>o.g);for(const o of A){const z=o.x?o.t:o.t+R.WIN[o.k],S=new Set([o.b]);for(const g of G)if(g.d===o.d&&g.t>=o.t-DAY&&g.t<=z)S.add(g.b);o.n=S.size;o.star=o.g&&o.n>=R.STAR}
  return A}
/* 지금 들어가도 되는지: 절반 익절 전이고, 진입가에서 손절 쪽으로 0.25배, 익절 쪽으로 0.5배 안이고, 시간이 남았을 때 */
const gone=o=>(o.px-o.e)*o.d/o.rk,can=(o,now)=>!o.x&&o.g&&!o.tk&&gone(o)>=R.LO&&gone(o)<=R.HI&&now<o.t+R.WIN[o.k];
return{COINS,T0,W0,R,H,DAY,group,calc,btcUp,merge,can,gone,week,dayNo}})();
if(typeof module!=='undefined')module.exports=TOP20;
/* ==== 시세 받기 (브라우저에서만) ====
   1시간 봉을 W0부터 1,500개씩 받아요. 다 찬 묶음은 바뀌지 않으니 이 브라우저에 두고(od-top20-v1), 다음부터는 뒤에 새로 생긴 봉만 받아요. 처음에 2~3MB, 그 뒤로는 아주 작아요 */
if(typeof document!=='undefined')Object.assign(TOP20,(()=>{
const{COINS,W0,H,DAY,group,calc,btcUp,merge,dayNo}=TOP20,PG=1500,CN='od-top20-v1',KEY=`./top20-bars/${W0}/`;
const K=new Map(),Z=new Map(),bad=new Set();let D0=null,U=null,st=null,busy=null;
const get=async(b,iv,from,n,to)=>(await OD.binTry(()=>OD.fjson(`https://fapi.binance.com/fapi/v1/klines?symbol=${b}USDT&interval=${iv}&startTime=${from}${to?'&endTime='+to:''}&limit=${n}`),3)).map(r=>({t:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4],v:+r[5]}));
const keep=async(k,n,f)=>{let c=null;try{c=await caches.open(CN);const r=await c.match(KEY+k);if(r)return(await r.json()).map(([t,o,h,l,c,v])=>({t,o,h,l,c,v}))}catch(e){}
  const B=await f();if(c&&B.length===n)try{await c.put(KEY+k,new Response(JSON.stringify(B.map(b=>[b.t,b.o,b.h,b.l,b.c,b.v])),{headers:{'content-type':'application/json'}}))}catch(e){}return B};
/* 기준 날짜(W0)를 바꾸면 그 전 묶음은 지워요 */
const tidy=async()=>{try{const c=await caches.open(CN);for(const q of await c.keys())if(!q.url.includes(KEY.slice(1)))await c.delete(q)}catch(e){}};
/* 마지막 봉은 받을 때 아직 안 끝난 봉이라 늘 다시 받아요 */
async function fill(b){let k=K.get(b);
  if(!k){k=[];for(let s=W0;s+PG*H<Date.now()-2*H;s+=PG*H)k.push(...await keep(`${b}/${s}`,PG,()=>get(b,'1h',s,PG,s+PG*H-1)))}
  for(let i=0;i<30;i++){const s=k.length?k[k.length-1].t:W0,n=Math.min(PG,Math.max(2,Math.ceil((Date.now()-s)/H)+1)),B=await get(b,'1h',s,n);if(!B.length)break;
    while(k.length&&k[k.length-1].t>=B[0].t)k.pop();for(const x of B)k.push(x);if(B.length<n)break}
  K.set(b,k)}
const pool=async(L,k,f)=>{let i=0;await Promise.all(Array.from({length:k},async()=>{while(i<L.length)await f(L[i++])}))};
/* all: 20개 모두, 아니면 화면에 떠 있는 코인과 못 받은 코인만. 결과 {t 본 시각, full 20개를 모두 본 시각, A 모든 거래, C 코인마다, up 비트코인이 100일 평균 위인지, bad 못 받은 코인} */
async function work(all,say){let err=null,n=0;if(!D0){D0=await keep('BTC-1d',101,()=>get('BTC','1d',W0-101*DAY,101,W0-1));tidy()}
  const L=all||!st?COINS:COINS.filter(b=>bad.has(b)||Z.get(b)&&(Z.get(b).ready.length||Z.get(b).L.some(o=>!o.x&&o.g)));
  await pool(L,4,async b=>{try{await fill(b);bad.delete(b)}catch(e){bad.add(b);err=e}say(++n,L.length)});
  const z=K.get('BTC');if(!z)throw err||new Error('비트코인 봉을 받지 못했어요');
  if(L.includes('BTC')||!U)U=btcUp([...D0,...group(z,DAY).slice(0,-1)]);
  for(const b of L){const k=K.get(b);if(k&&k.length)Z.set(b,{...calc(k,k.length-1,U),b,i:COINS.indexOf(b),dp:Math.max(...k.slice(-200).map(x=>(String(x.c).split('.')[1]||'').length))})}
  const C=COINS.map(b=>Z.get(b)).filter(Boolean);
  return st={t:Date.now(),full:all||!st?Date.now():st.full,C,A:merge(C),up:U.has(dayNo(z[z.length-1].t)-1),bad:COINS.filter(b=>bad.has(b))}}
/* 한 번에 하나만. 일부만 보는 중에 20개 모두를 부르면 끝난 뒤에 이어서 봐요 */
async function update(all,say=()=>{}){if(busy){const b=busy;if(!all||b.all)return b.p;await b.p.catch(()=>{});return update(all,say)}
  const p=work(all,say).finally(()=>{busy=null});busy={p,all};return p}
return{update}})());
