/* 사이트에 없던 데이터로 급등 신호를 다시 본 계산 (2026-12-07 추가 시험)
   연구 화면(study.html)의 "사이트에 없던 데이터로 다시 보기"부터 "근거가 안 나온 데이터, 그리고 미리 담기"까지의 표를 만든 코드입니다. 사이트가 불러 쓰는 파일은 아닙니다.

   돌리는 법
   1) 먼저 research/pump-study-2026-12-07.js 를 불러 RS.run() 을 끝냅니다 (급등 신호 3,625건, 큰 급등 1,809건, 일별 표, 거래 틀).
   2) 같은 화면 콘솔에서  (0,eval)(await (await fetch('./research/ext-data-2026-12-07.js')).text());  await RS.xrun();
      RS._XT 에 표의 숫자가 들어갑니다. 처음 돌리면 빗썸·바이비트에서 받는 데 20분쯤 걸립니다 (브라우저 저장소 od-ext-v1 에 보관).
      2026-12-07에 받은 값으로는 JSON.stringify(RS._XT) 길이 10355, RS.xck 값 918144464 가 나왔습니다.
      빗썸·바이비트 값은 저장소에 없어 실행할 때 다시 받습니다. 거래소가 과거 기록 제공 범위를 줄이면 같은 숫자가 안 나올 수 있습니다.

   데이터 (모두 무료, 가입 없음)
   - 바이낸스 공개 과거 파일 data.binance.vision: 선물 metrics(5분 간격 미결제약정, 상위 트레이더·전체 계정 롱숏 비율), bookDepth(호가 두께),
     aggTrades(체결), 일봉 파일 목록(현물·선물 상장 구간). 받는 코드와 요약 코드는 research/ext-2026-12-07/*.py,
     그 결과가 research/ext-2026-12-07/data/*.json.gz 입니다 (신호 시각 목록 events.json.gz 포함, 설명은 README.txt).
   - 빗썸 공개 API: 원화 일봉, 신호 전 48시간 1시간봉, 테더 원화 값.  업비트는 브라우저 요청을 10초에 1번으로 막아 쓰지 않았습니다.
   - 바이비트 공개 API: 계정 롱숏 비율(1시간).
   - 공포탐욕 지수(alternative.me), 스테이블코인 공급(DefiLlama), 비트코인 변동성 지수 DVOL(Deribit), 코인베이스 BTC 값(Coinbase Exchange).

   미래 값을 미리 보지 않게 한 것
   - 바이낸스 값은 신호 시각보다 5분 이상 전에 찍힌 마지막 값, 바이비트 비율은 신호 1시간 전에 찍힌 값
   - 빗썸은 신호 시각까지 끝난 1시간봉만, 테더 원화 값은 신호 전에 끝난 일봉(한국 시간 자정) 종가
   - 체결·호가 요약은 신호 직전 1시간, 6시간, 24시간 창. 시장 분위기 지표는 그날 0시(UTC)에 알 수 있는 값
   - 3등분 경계는 앞 기간(2026-08-01 전)에서만 정함
   - 빗썸에 있던 코인인지는 오늘의 상장 목록이 아니라 신호 전 48시간에 빗썸 봉이 있었는지로 판단
   - 바이낸스 현물 상장 여부는 신호 날짜가 현물 일봉 파일의 첫 날과 마지막 날 사이인지로 판단

   거래 계산은 앞 시험과 같습니다: 바이비트 1시간 봉, 왕복 비용 0.15%, 실제 펀딩비, 앞 = 2025-12 ~ 2026-07, 뒤 = 2026-08 ~ 2026-12.
*/
(function(){
const RS=window.RS,H=3600000,D=864e5;if(!RS||!RS.EV)throw new Error('먼저 pump-study-2026-12-07.js 를 불러 RS.run() 을 끝내세요');
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),mean=RS.mean,r2=x=>x==null||!isFinite(x)?null:Math.round(x*100)/100,r1=x=>x==null||!isFinite(x)?null:Math.round(x*10)/10;
const ALL=()=>[...RS.EV,...RS.EV20];
/* ---------- 0. 보관 ---------- */
RS.XDIR=RS.XDIR||'./research/ext-2026-12-07/data/';
RS.xgz=async f=>{const r=await fetch(RS.XDIR+f+'.json.gz',{cache:'no-store'});if(!r.ok)throw new Error(f+' '+r.status);return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text())};
const CN='od-ext-v1',ck=k=>'https://ext.local/'+k;
RS.xcget=async k=>{const c=await caches.open(CN);const r=await c.match(ck(k));return r?r.json():null};
RS.xcput=async(k,v)=>{const c=await caches.open(CN);await c.put(ck(k),new Response(JSON.stringify(v),{headers:{'content-type':'application/json'}}))};
RS.kbase=s=>s.replace(/USDT$/,'').replace(/^(1000000|10000|1000)/,'').replace(/(1000000|10000|1000)$/,'');
RS.kscale=s=>{const m=String(s).match(/^(1000000|10000|1000)(?=[A-Z])|(1000000|10000|1000)USDT$/);return m?+(m[1]||m[2]):1};
/* ---------- 1. 바이낸스 과거 파일에서 만든 값 붙이기 (research/ext-2026-12-07/*.py 가 만든 파일) ---------- */
RS.xattach=async function(){const out={};
  /* 1-1 롱숏 비율·미결제약정: 신호 시점과 1,4,24,72,168시간 전 */
  let J=await RS.xgz('x-pos-ev');let B=J.base*1000,n=0;
  for(const [name,L] of [['ev',RS.EV],['ev20',RS.EV20]]){const idx=new Map();for(const s in J[name])for(const row of J[name][s])idx.set(s+'|'+row[0],row);
    for(const e of L){const row=idx.get(e.sym+'|'+((e.t-B)/H));e.X=null;if(!row)continue;const g=(o,k)=>row[2+o*6+k]==null?NaN:row[2+o*6+k]/1e4;const X={bp:row[1]};
      ['ta','tp','ga','oi'].forEach((nm,o)=>{X[nm]=[0,1,2,3,4,5].map(k=>g(o,k))});e.X=X;if(isFinite(X.tp[0])&&isFinite(X.ga[0]))n++}}
  out.pos=n;
  /* 1-2 호가 두께 */
  J=await RS.xgz('x-depth-ev');B=J.base*1000;n=0;
  for(const [name,L] of [['ev',RS.EV],['ev20',RS.EV20]]){const idx=new Map();for(const s in J[name])for(const row of J[name][s])idx.set(s+'|'+row[0],row);
    for(const e of L){const r=idx.get(e.sym+'|'+((e.t-B)/H));e.DP=null;if(!r)continue;const g=i=>r[i]==null?NaN:r[i];const w=o=>({b1:g(o),a1:g(o+1),b2:g(o+2),a2:g(o+3),b5:g(o+4),a5:g(o+5)});e.DP={w1:w(1),w6:w(7),rf:w(13)};n++}}
  out.depth=n;
  /* 1-3 주문 크기별 체결: 구간 0 <1천, 1 1천~1만, 2 1만~3만, 3 3만~10만, 4 10만 달러↑ (매수,매도) */
  J=await RS.xgz('x-agg-ev');B=J.base*1000;n=0;
  const W=(r,o)=>{const a=r.slice(o,o+10);if(a[0]==null)return null;const tot=a.reduce((s,x)=>s+x,0);const bB=a[4]+a[6]+a[8],bS=a[5]+a[7]+a[9];const tb=a[0]+a[2]+a[4]+a[6]+a[8];
    return {tot,bigSh:(bB+bS)/tot,bigImb:(bB+bS)>0?(bB-bS)/(bB+bS):NaN,bigNet:(bB-bS)/tot,smImb:(a[0]-a[1])/(a[0]+a[1]),allImb:(2*tb-tot)/tot}};
  for(const [name,L] of [['ev',RS.EV],['ev20',RS.EV20]]){const idx=new Map();for(const s in J[name])for(const row of J[name][s])idx.set(s+'|'+row[0],row);
    for(const e of L){const r=idx.get(e.sym+'|'+((e.t-B)/H));e.AG=null;if(!r)continue;const w24=W(r,21);if(!w24||!(w24.tot>0))continue;e.AG={w1:W(r,1),w6:W(r,11),w24,rf:W(r,32)};n++}}
  out.agg=n;
  /* 1-4 바이낸스 선물 첫 거래일, 현물 첫·마지막 거래일 (이름이 달라도 값 대조로 같은 코인임을 확인한 것만). sp = 신호 때 현물에 상장돼 있었나 */
  J=await RS.xgz('x-listing');RS.XL=J;const dd=s=>s?Date.parse(s+'T00:00:00Z'):NaN;
  for(const e of ALL()){const l=J[e.sym]||{};e.LS={dbf:(e.t-dd(l.bf))/D,dbs:(e.t-dd(l.bs))/D,sp:!!l.bs&&e.t>=dd(l.bs)&&e.t<dd(l.be)+2*D}}
  /* 1-5 일별 표(00:00 UTC)에 롱숏 비율·미결제약정 */
  J=await RS.xgz('x-pos-pan');const P=RS.P,c=P.c,D0=20393;['x_ga','x_tp','x_div','x_dga7','x_dtp7','x_boi1','x_boi7'].forEach(k=>{c[k]=new Float32Array(P.cap).fill(NaN)});n=0;
  for(let r=0;r<P.n;r++){const p=J.pan[RS.syms[c.coin[r]]];if(!p)continue;const i=c.day[r]-D0;if(i<0||i>=p.ga.length)continue;const g=(a,k)=>a[k]==null?NaN:a[k]/1e4;
    const ga=g(p.ga,i),tp=g(p.tp,i),oi=g(p.oi,i);if(isFinite(ga))n++;c.x_ga[r]=ga;c.x_tp[r]=tp;c.x_div[r]=tp-ga;if(i>=1)c.x_boi1[r]=oi-g(p.oi,i-1);
    if(i>=7){c.x_dga7[r]=ga-g(p.ga,i-7);c.x_dtp7[r]=tp-g(p.tp,i-7);c.x_boi7[r]=oi-g(p.oi,i-7)}}
  out.pan=n;return out};
/* ---------- 2. 브라우저에서 직접 받는 값 (빗썸 원화 봉, 바이비트 계정 롱숏 비율, 시장 분위기 지표) ---------- */
const kst=t=>new Date(t+9*H).toISOString().slice(0,19);   /* 빗썸 v1 의 to 는 한국 시간 */
const crow=x=>[Date.parse(x.candle_date_time_utc+'Z'),x.opening_price,x.high_price,x.low_price,x.trade_price,x.candle_acc_trade_price];
let BQ=0;const bpace=async()=>{const t=Math.max(Date.now(),BQ);BQ=t+260;const w=t-Date.now();if(w>0)await sleep(w)};
const bget=async u=>{for(let k=0;k<5;k++){await bpace();try{const r=await fetch(u);if(r.status===200){const j=await r.json();if(Array.isArray(j))return j;if(j&&j.error)return []}else if(r.status===404)return []}catch(e){}await sleep(2000*(k+1))}throw new Error('fail')};
/* 빗썸 일봉(한국 시간 0시 기준, 400일) */
RS.btDayJob=async function(){const J=RS.btd={st:'run',done:0,err:[],n:0};if(!RS.KB){const bm=await (await fetch('https://api.bithumb.com/v1/market/all')).json();RS.KB=bm.filter(m=>m.market.startsWith('KRW-')).map(m=>m.market.slice(4))}
  const coins=[...new Set(['USDT',...RS.syms.map(RS.kbase).filter(b=>RS.KB.includes(b))])];J.n=coins.length;const end=Date.UTC(2026,11,7);
  const one=async cn=>{try{if(await RS.xcget('btd/'+cn)){J.done++;return}const M=new Map();let to=end;for(let g=0;g<2;g++){const L=await bget(`https://api.bithumb.com/v1/candles/days?market=KRW-${cn}&count=200&to=${kst(to)}`);for(const x of L){const a=crow(x);M.set(a[0],a)}if(L.length<200)break;to=Math.min(...L.map(x=>Date.parse(x.candle_date_time_utc+'Z')))}
      await RS.xcput('btd/'+cn,[...M.values()].sort((a,b)=>a[0]-b[0]))}catch(e){J.err.push(cn+':'+e.message)}J.done++};
  const q=coins.slice();await Promise.all([0,1,2].map(async()=>{while(q.length)await one(q.shift())}));J.st='done';return J};
/* 빗썸 1시간봉: 신호 전 48시간 */
RS.btEvJob=async function(){const J=RS.bte={st:'run',done:0,err:[],n:0,hit:0};const set=new Set(RS.KB);const L=[];const seen=new Set();for(const e of ALL()){const b=RS.kbase(e.sym);if(!set.has(b))continue;const k=b+'|'+e.t;if(seen.has(k))continue;seen.add(k);L.push([b,e.t,k])}J.n=L.length;
  const store=(await RS.xcget('bte/all'))||{};RS.BTE=store;let dirty=0;
  const one=async([b,t,k])=>{try{if(!store[k]){const A=await bget(`https://api.bithumb.com/v1/candles/minutes/60?market=KRW-${b}&count=49&to=${kst(t)}`);store[k]=A.map(crow).filter(a=>a[0]<t&&a[0]>=t-49*H).map(a=>[(t-a[0])/H,a[4],Math.round(a[5])]);dirty++;if(dirty%200===0)await RS.xcput('bte/all',store)}if(store[k].length)J.hit++}catch(e){J.err.push(k+':'+e.message)}J.done++};
  const q=L.slice();await Promise.all([0,1,2].map(async()=>{while(q.length)await one(q.shift())}));await RS.xcput('bte/all',store);J.st='done';return J};
/* 바이비트 계정 롱숏 비율(1시간): 신호 전 25시간 */
let YQ=0;const ypace=async()=>{const t=Math.max(Date.now(),YQ);YQ=t+130;const w=t-Date.now();if(w>0)await sleep(w)};
RS.byrJob=async function(){const J=RS.byr={st:'run',done:0,err:[],n:0,hit:0};const store=(await RS.xcget('byr/all'))||{};RS.BYR=store;const seen=new Set(),T=[];for(const e of ALL()){const k=e.sym+'|'+e.t;if(seen.has(k))continue;seen.add(k);T.push([e.sym,e.t,k])}J.n=T.length;let dirty=0;
  const one=async([s,t,k])=>{try{if(!store[k]){let L=null;for(let a=0;a<4;a++){await ypace();try{const r=await fetch(`https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${s}&period=1h&limit=30&startTime=${t-25*H}&endTime=${t}`);const j=await r.json();if(j.retCode===0){L=j.result.list||[];break}if(j.retCode===10006)await sleep(3000)}catch(x){}await sleep(1500*(a+1))}
      if(L===null)throw new Error('fail');store[k]=L.map(x=>[Math.round((t-+x.timestamp)/H),+x.buyRatio]).filter(x=>x[0]>=0&&x[0]<=25);dirty++;if(dirty%300===0)await RS.xcput('byr/all',store)}if(store[k].length)J.hit++}catch(x){J.err.push(k)}J.done++};
  const q=T.slice();await Promise.all([0,1,2].map(async()=>{while(q.length)await one(q.shift())}));await RS.xcput('byr/all',store);J.st='done';return J};
/* 시장 분위기: 공포탐욕 지수, 스테이블코인 공급, 비트코인 변동성 지수(DVOL), 코인베이스 프리미엄 (모두 일별) */
RS.rgGet=async function(){const G=RS.RG={};const j=async u=>{const r=await fetch(u);if(!r.ok)throw new Error(u.slice(8,40)+' '+r.status);return r.json()};
  let a=await j('https://api.alternative.me/fng/?limit=420&format=json');G.fng=new Map(a.data.map(x=>[Math.floor(+x.timestamp*1000/D),+x.value]));
  a=await j('https://stablecoins.llama.fi/stablecoincharts/all');G.stab=new Map(a.map(x=>[Math.floor(+x.date*1000/D),x.totalCirculatingUSD.peggedUSD]));
  a=await j(`https://www.deribit.com/api/v2/public/get_volatility_index_data?currency=BTC&start_timestamp=${Date.UTC(2025,9,1)}&end_timestamp=${Date.UTC(2026,11,7)}&resolution=1D`);G.dvol=new Map(a.result.data.map(x=>[Math.floor(x[0]/D),x[4]]));
  const cb=new Map();for(const [s,e] of [[Date.UTC(2025,9,15),Date.UTC(2026,3,30)],[Date.UTC(2026,3,30),Date.UTC(2026,11,7)]]){const x=await j(`https://api.exchange.coinbase.com/products/BTC-USD/candles?granularity=86400&start=${new Date(s).toISOString()}&end=${new Date(e).toISOString()}`);for(const y of x)cb.set(Math.floor(y[0]*1000/D),y[4]);await sleep(400)}
  const b=await j(`https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&startTime=${Date.UTC(2025,9,15)}&limit=1000`);const bn=new Map(b.map(k=>[Math.floor(k[0]/D),+k[4]]));G.cbp=new Map();for(const [d,v] of cb)if(bn.has(d))G.cbp.set(d,v/bn.get(d)-1);
  return {fng:G.fng.size,stab:G.stab.size,dvol:G.dvol.size,cbp:G.cbp.size}};
RS.xfetch=async function(){await RS.btDayJob();await RS.btEvJob();await RS.byrJob();return RS.rgGet()};
/* 받은 값을 신호와 일별 표에 붙이기 */
RS.xkr=async function(){const out={};
  if(!RS.KB){const bm=await (await fetch('https://api.bithumb.com/v1/market/all')).json();RS.KB=bm.filter(m=>m.market.startsWith('KRW-')).map(m=>m.market.slice(4))}
  if(!RS.BTE)RS.BTE=(await RS.xcget('bte/all'))||{};if(!RS.BYR)RS.BYR=(await RS.xcget('byr/all'))||{};
  RS.BTD={};for(const cn of [...new Set(['USDT',...RS.syms.map(RS.kbase).filter(b=>RS.KB.includes(b))])]){const a=await RS.xcget('btd/'+cn);if(a)RS.BTD[cn]=a}
  /* 테더 원화 값: 신호 전에 끝난 마지막 일봉 종가 */
  const U=RS.BTD.USDT;const rate=t=>{let lo=0,hi=U.length-1,ans=-1;while(lo<=hi){const m=(lo+hi)>>1;if(U[m][0]+D<=t){ans=m;lo=m+1}else hi=m-1}return ans<0?NaN:U[ans][4]};
  let n=0;const byC={};
  for(const e of ALL()){e.KR=null;const b=RS.kbase(e.sym),sc=RS.kscale(e.sym),A=RS.BTE[b+'|'+e.t];if(!A||!A.length)continue;const r=rate(e.t);if(!isFinite(r))continue;
    let v24=0,vRef=0,c1=NaN,h1=99;for(const [h,c,v] of A){if(h<=24){v24+=v;if(h<h1){h1=h;c1=c}}else if(h<=48)vRef+=v}
    const kv=v24/r;const K={kv,share:kv/(kv+e.v24),kvr:vRef>0?v24/vRef:NaN,prem:h1<=2?(c1/r*sc)/e.p-1:NaN};e.KR=K;n++;if(isFinite(K.prem))(byC[b]=byC[b]||[]).push(K.prem)}
  /* 이름만 같고 다른 코인: 프리미엄 중앙값이 ±15% 밖이면 뺌 */
  RS.KBAD=new Set();for(const b in byC){const v=byC[b].slice().sort((x,y)=>x-y),m=v[Math.floor(v.length/2)];if(Math.abs(m)>.15)RS.KBAD.add(b)}
  for(const e of ALL())if(e.KR&&RS.KBAD.has(RS.kbase(e.sym))){e.KR=null;n--}
  out.kr=n;out.kbad=[...RS.KBAD];
  /* 바이비트: 신호 1시간 전에 찍힌 값 */
  n=0;for(const e of ALL()){e.BY=null;const A=RS.BYR[e.sym+'|'+e.t];if(!A||!A.length)continue;const m=new Map(A);const v=m.get(1);if(v==null)continue;e.BY={g:v};n++}out.by=n;
  /* 시장 분위기: 그날 0시(UTC)에 알 수 있는 값 */
  const G=RS.RG;if(G){const g=(m,x)=>m.has(x)?m.get(x):NaN;for(const e of ALL()){const d=Math.floor(e.t/D);e.RG={fng:g(G.fng,d),stab30:g(G.stab,d)/g(G.stab,d-30)-1,dvol:g(G.dvol,d-1),cbp:g(G.cbp,d-1)}}}
  /* 일별 표: 0시(UTC) 전에 끝난 마지막 빗썸 일봉(전날 15:00 UTC 마감) */
  const P=RS.P,c=P.c;['k_vr1','k_share','k_prem'].forEach(k=>{c[k]=new Float32Array(P.cap).fill(NaN)});const cache=await caches.open('od-study-v1');const UM=new Map(U.map(a=>[a[0],a[4]]));
  const byCoin=new Map();for(let r=0;r<P.n;r++){const ci=c.coin[r];(byCoin.get(ci)||byCoin.set(ci,[]).get(ci)).push(r)}n=0;
  for(const [ci,rows] of byCoin){const s=RS.syms[ci],b=RS.kbase(s),sc=RS.kscale(s),A=RS.BTD[b];if(!A||!A.length||RS.KBAD.has(b))continue;const M=new Map(A.map(a=>[a[0],a]));
    const j=await (await cache.match('https://study.local/'+s)).json();const K=new Map(j.K.map(k=>[k[0],k[4]]));
    for(const r of rows){const d=c.day[r];const cs=x=>(x-2)*D+15*H;const a=M.get(cs(d));if(!a)continue;let s7=0,n7=0;for(let i=1;i<=7;i++){const q=M.get(cs(d-i));if(q){s7+=q[5];n7++}}
      if(n7>=5&&s7>0)c.k_vr1[r]=Math.log(a[5]/(s7/n7));const u=UM.get(cs(d));if(u>0){const kv=a[5]/u;if(c.tv1[r]>0)c.k_share[r]=kv/(kv+c.tv1[r]);const bp=K.get((d-1)*D+14*H);if(bp>0)c.k_prem[r]=(a[4]/u*sc)/bp-1}n++}}
  out.kpan=n;return out};
/* ---------- 3. 시험 도구 ---------- */
const Sd='S|pk10|0.15|0|48',Sn='S|now|0.15|0|48',Ln='L|now|0.1|0.2|72';   /* 늦은 숏(10% 더 오르면 진입) · 바로 숏 · 추격 롱(손절 10%, 익절 20%, 72시간) */
const fin=isFinite;
const dv=e=>e.X?e.X.tp[0]-e.X.ga[0]:NaN,    /* 상위 트레이더 포지션 롱 비중 − 전체 계정 롱 비중 (바이낸스) */
  ga=e=>e.X?e.X.ga[0]:NaN,                  /* 전체 계정 롱 비중 (바이낸스) */
  gb=e=>e.BY?e.BY.g:NaN,                    /* 계정 롱 비중 (바이비트) */
  pr=e=>e.KR?e.KR.prem:NaN,                 /* 빗썸 원화 값 ÷ 테더 원화 값 ÷ 바이비트 값 − 1 */
  kvr=e=>e.KR?e.KR.kvr:NaN,                 /* 빗썸 24시간 거래액 ÷ 그 전 24시간 */
  bs=e=>e.AG?e.AG.w24.bigSh:NaN,            /* 1만 달러↑ 주문이 24시간 거래액에서 차지한 비중 */
  dS=e=>e.AG&&e.AG.rf?e.AG.w24.bigSh-e.AG.rf.bigSh:NaN,   /* 그 비중이 전날보다 얼마나 늘었나 */
  sm=e=>e.AG?e.AG.w24.smImb:NaN,            /* 1천 달러↓ 주문의 (매수−매도)/(매수+매도) */
  hs=e=>!!(e.LS&&e.LS.sp),                  /* 신호 때 바이낸스 현물에 상장돼 있었나 */
  onBt=e=>!!e.KR,                           /* 신호 때 빗썸 원화 시장에서 거래되고 있었나 (신호 전 48시간에 빗썸 1시간봉이 있음). 오늘의 상장 목록이 아니라 그때 기준 */
  noBt=e=>!e.KR&&!RS.KBAD.has(RS.kbase(e.sym));   /* 그때 빗썸에 없던 코인 (이름만 같은 다른 코인은 양쪽에서 뺌) */
RS.xf_={dv,ga,gb,pr,kvr,bs,dS,sm,hs,onBt,noBt};
/* 꺼지는 쪽 표시 수 − 더 가는 쪽 표시 수 (값이 3가지 이상 있을 때만) */
RS.xscore=e=>{let f=0,c=0,k=0;const d=dv(e);if(fin(d)){k++;if(d<=0)f++;else c++}const b=gb(e);if(fin(b)){k++;if(b>=.6)f++;else if(b<.5)c++}const p=pr(e);if(fin(p)){k++;if(p>=.005)f++}
  const s=sm(e);if(fin(s)){k++;if(s>=.03)f++;else if(s<0)c++}const x=dS(e);if(fin(x)){k++;if(x>=.05)f++;else if(x<.02)c++}if(!hs(e))c++;return k>=3?f-c:NaN};
const sc=RS.xscore;
/* 같은 진입 방식의 손절·익절·보유 36가지 중 앞·뒤 기간 모두 플러스인 수 */
RS.xfam=function(L,dir,en){const ids=Object.keys(RS.TI).filter(x=>x.startsWith(dir+'|'+en+'|'));let both=0;for(const id of ids){const z=RS.gst(L,id,{fund:true});if(z.n&&z.A>0&&z.B>0)both++}return both};
/* [신호, 거래, 승률, 평균, 앞, 뒤, 앞 거래, 뒤 거래, 36가지 중 앞뒤 플러스, BTC 헤지 평균, 비용 0.3%+손절 미끄러짐 1% 평균, 가장 좋았던 10건을 뺀 평균, 주 단위 t] 실제 펀딩비 반영 */
RS.xrow=function(L,id){const z=RS.gst(L,id,{fund:true});if(!z.n)return null;const d=id.split('|'),hz=RS.gst(L,id,{fund:true,hedge:true}),sz=RS.gst(L,id,{fund:true,cost:.003,slip:.01});
  const V=RS.gvals(L,id,{fund:true}).map(x=>x.v).sort((a,b)=>b-a);
  return [L.length,z.n,z.win,z.avg,z.A,z.B,z.nA,z.nB,RS.xfam(L,d[0],d[1]),hz.avg,sz.avg,V.length>10?r2(mean(V.slice(10))*100):null,z.tWk]};
/* 구간 한 줄: [앞 신호, 뒤 신호, 24시간 뒤 BTC 대비 평균 앞, 뒤, 3일 뒤 앞, 뒤, 늦은 숏 평균, 앞, 뒤, 바로 숏 평균, 앞, 뒤, 추격 롱 평균, 앞, 뒤] */
RS.xpath=function(L){const A=L.filter(e=>e.t<RS.SPLIT),B=L.filter(e=>e.t>=RS.SPLIT);const m=(G,k)=>{const v=G.map(e=>e['o'+k]-e['bo'+k]).filter(fin);return v.length?r2(mean(v)*100):null};
  const g=id=>{const z=RS.gst(L,id,{fund:true});return z.n?[z.avg,z.A,z.B]:[null,null,null]};return [A.length,B.length,m(A,24),m(B,24),m(A,72),m(B,72),...g(Sd),...g(Sn),...g(Ln)]};
/* 같은 주 안에서 조건 표시를 섞어 평균 차이가 우연히 나올 확률: [앞 차이, p, 뒤 차이, p, 전체 차이, p] */
RS.xpermX=function(X0,f,N=5000){const W=7*D;const X=X0.map(x=>({v:x.v,g:f(x.e)?1:0,w:Math.floor(x.t/W),p:x.t<RS.SPLIT?0:1}));const res=[];
  for(const p of [0,1,2]){const Y=p===2?X:X.filter(x=>x.p===p);const diff=G=>{let a=0,na=0,b=0,nb=0;Y.forEach((x,i)=>{if(G[i]){a+=x.v;na++}else{b+=x.v;nb++}});return a/na-b/nb};const g0=Y.map(x=>x.g),d0=diff(g0);
    const byW=new Map();Y.forEach((x,i)=>{(byW.get(x.w)||byW.set(x.w,[]).get(x.w)).push(i)});let ge=0,s=12345;const rnd=()=>{s|=0;s=s+0x6D2B79F5|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
    for(let k=0;k<N;k++){const g=g0.slice();for(const ix of byW.values()){for(let i=ix.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));const t=g[ix[i]];g[ix[i]]=g[ix[j]];g[ix[j]]=t}}if(Math.abs(diff(g))>=Math.abs(d0))ge++}
    res.push(r2(d0*100),Math.round(ge/N*10000)/10000)}return res};
RS.xperm=(L,id,f,N)=>RS.xpermX(RS.gvals(L,id,{fund:true}),f,N);
RS.xperm24=(L,f,N)=>RS.xpermX(L.filter(e=>fin(e.o24-e.bo24)).map(e=>({v:e.o24-e.bo24,t:e.t,e})),f,N);
/* 3등분(경계는 앞 기간에서): [늦은 숏 낮은쪽 앞, 뒤, 높은쪽 앞, 뒤, 추격 롱 낮은쪽 앞, 뒤, 높은쪽 앞, 뒤, 낮은쪽 신호, 높은쪽 신호] */
RS.xter=function(L,fn){const cu=RS.cut3(L,fn);if(!cu)return null;const lo=[],hi=[];for(const e of L){const v=fn(e);if(v==null||!fin(v))continue;if(v<cu[0])lo.push(e);else if(v>=cu[1])hi.push(e)}
  const c=(G,id)=>{const z=RS.gst(G,id,{fund:true});return [z.A,z.B]};return [...c(lo,Sd),...c(hi,Sd),...c(lo,Ln),...c(hi,Ln),lo.length,hi.length]};
/* 미리 담기 묶음: [하루 개수, 7일 안 급등 %, 앞, 뒤, 급등 뜨면 팔기+손절 10% 성과, 앞, 뒤, 손절 %, 급등에 판 %] */
RS.xppn=function(cond){const s=RS.pp2('x',cond);const f=re=>{const m=s.match(re);return m?m.slice(1).map(Number):[null]};
  return [...f(/하루 ([\d.]+)개/),...f(/7일 안 급등 (-?[\d.]+)\(t[^;]*; 앞(-?[\d.]+) 뒤(-?[\d.]+)\)/),...f(/급등 뜨면 팔기\+손절10 (-?[\d.]+)\(t[^;]*; 앞(-?[\d.]+) 뒤(-?[\d.]+)\)/),...f(/이익 비율 \S+ \S+ \S+ 손절 (-?[\d.]+)\(/),...f(/급등에 판 비율 (-?[\d.]+)\(/)]};
/* ---------- 4. 연구 화면 표의 숫자 ---------- */
RS.xtables=function(){const E=RS.EV,E2=RS.EV20,T={};const F=(L,f)=>L.filter(f);const sp=e=>e.ld==='spot';const cnt=k=>{let n=0;for(let r=0;r<RS.P.n;r++)if(fin(RS.P.c[k][r]))n++;return n};
  /* 값이 있는 신호 수 */
  T.cov={ev:E.length,ev20:E2.length,dv:F(E,e=>fin(dv(e))).length,dv20:F(E2,e=>fin(dv(e))).length,gb:F(E,e=>fin(gb(e))).length,gb20:F(E2,e=>fin(gb(e))).length,pr:F(E,e=>fin(pr(e))).length,pr20:F(E2,e=>fin(pr(e))).length,
    sm:F(E,e=>fin(sm(e))).length,dS:F(E,e=>fin(dS(e))).length,dp:F(E,e=>e.DP&&fin(e.DP.w1.b1)).length,sc:F(E,e=>fin(sc(e))).length,sc20:F(E2,e=>fin(sc(e))).length,hs:F(E,hs).length,bt:F(E,onBt).length,
    pan:RS.P.n,panX:cnt('x_ga'),panK:cnt('k_vr1'),btCoins:new Set([...E,...E2].filter(onBt).map(e=>RS.kbase(e.sym))).size,xCoins:RS.syms.filter(s=>RS.XL[s]&&RS.XL[s].bf).length};
  /* 표 1: 조건 × 방법 */
  const R=[['Z1',E,Sd],['Z2',E,Sn],['Z3',E,Ln],['Z4',E2,Sd],['Z5',E2,Sn],['Z6',E2,Ln],
    ['A1',F(E,e=>dv(e)<=0),Sd],['A2',F(E,e=>dv(e)>0),Sd],['A3',F(E,e=>sp(e)&&dv(e)<=0),Sd],['A4',F(E2,e=>dv(e)<=0),Sd],['A5',F(E2,e=>dv(e)>0),Sd],['A6',F(E2,e=>sp(e)&&dv(e)<=0),Sd],['A7',F(E2,e=>sp(e)&&dv(e)>0),Sd],
    ['A8',F(E,e=>dv(e)>.1),Ln],['A9',F(E2,e=>dv(e)>.1),Ln],['A10',F(E2,e=>dv(e)<=0),Ln],['A11',F(E,e=>ga(e)>=.7),Sd],['A12',F(E,e=>ga(e)<.5),Sd],
    ['B1',F(E,e=>gb(e)>=.6&&gb(e)<.7),Sn],['B2',F(E,e=>gb(e)<.5),Sn],['B3',F(E,e=>gb(e)<.5),Ln],['B4',F(E,e=>gb(e)>=.6&&gb(e)<.7),Ln],
    ['C1',F(E,e=>pr(e)>=.01),Sn],['C2',F(E,e=>pr(e)>=.01),Ln],['C3',F(E,e=>pr(e)>=.01&&kvr(e)>=5),Sd],['C4',F(E2,e=>pr(e)>=.01&&kvr(e)>=5),Sd],['C5',F(E,noBt),Sd],['C6',F(E,noBt),Ln],
    ['D1',F(E,e=>bs(e)>=.12),Sn],['D2',F(E,e=>bs(e)>=.12),Ln],['D3',F(E2,e=>dS(e)<.02),Ln],['D4',F(E2,e=>dS(e)<.02),Sn],['D5',F(E2,e=>dS(e)>=.05),Sn],['D6',F(E,e=>sm(e)<0),Sn],['D7',F(E2,e=>sm(e)>=.03),Sn],['D8',F(E,e=>sm(e)>=.03),Sn],
    ['E1',F(E,e=>!hs(e)),Sd],['E2',F(E,e=>!hs(e)),Ln],['E3',F(E,hs),Sd],['E4',F(E,hs),Ln],
    ['F1',F(E,e=>sc(e)<=-2),Ln],['F2',F(E,e=>sc(e)<=-2),Sd],['F3',F(E,e=>sc(e)>=2),Sd],['F4',F(E,e=>sc(e)>=2),Sn],['F5',F(E,e=>sc(e)>=2),Ln],
    ['F6',F(E2,e=>sc(e)<=-2),Ln],['F7',F(E2,e=>sc(e)<=-2),Sd],['F8',F(E2,e=>sc(e)>=2),Sd],['F9',F(E2,e=>sc(e)>=2),Sn],['F10',F(E2,e=>sc(e)>=2),Ln],['F11',F(E,e=>sc(e)<=-3),Ln],['F12',F(E2,e=>sc(e)<=-3),Ln]];
  T.r={};for(const [k,L,id] of R)T.r[k]=RS.xrow(L,id);
  /* 표 2: 구간별 신호 뒤 BTC 대비 평균과 세 가지 방법의 거래당 결과 */
  const bk=(L,f,cuts)=>{const o=[];for(let i=0;i<=cuts.length;i++){const lo=i?cuts[i-1]:-Infinity,hi=i<cuts.length?cuts[i]:Infinity;o.push(RS.xpath(F(L,e=>{const v=f(e);return fin(v)&&v>=lo&&v<hi})))}return o};
  const dvb=L=>[RS.xpath(F(L,e=>dv(e)<=-.1)),RS.xpath(F(L,e=>dv(e)>-.1&&dv(e)<=0)),RS.xpath(F(L,e=>dv(e)>0&&dv(e)<=.1)),RS.xpath(F(L,e=>dv(e)>.1))];
  const scb=L=>[RS.xpath(F(L,e=>sc(e)<=-3)),...[-2,-1,0,1,2].map(k=>RS.xpath(F(L,e=>sc(e)===k))),RS.xpath(F(L,e=>sc(e)>=3))];
  T.p={all:[RS.xpath(E),RS.xpath(E2)],dv:dvb(E),dv20:dvb(E2),gb:bk(E,gb,[.5,.6,.7]),pr:[...bk(E,pr,[-.005,.005,.015,.03]),RS.xpath(F(E,noBt))],
    sm:bk(E,sm,[0,.03]),dS:bk(E,dS,[.02,.05]),bs:bk(E,bs,[.06,.12]),hs:[RS.xpath(F(E,hs)),RS.xpath(F(E,e=>!hs(e)))],sc:scb(E),sc20:scb(E2)};
  /* 표 3: 근거가 안 나온 데이터 (3등분의 낮은 쪽·높은 쪽) */
  const im=(x,k)=>(x['b'+k]-x['a'+k])/(x['b'+k]+x['a'+k]),DPf=f=>e=>e.DP?f(e.DP,e):NaN,AGf=f=>e=>e.AG?f(e.AG):NaN;
  T.t=[DPf(d=>im(d.w1,1)),DPf(d=>Math.log((d.w1.b2+d.w1.a2)/(d.rf.b2+d.rf.a2))),DPf((d,e)=>Math.log((d.w1.b2+d.w1.a2)/e.v24)),e=>e.RG?e.RG.fng:NaN,e=>e.RG?e.RG.stab30:NaN,e=>e.RG?e.RG.dvol:NaN,e=>e.RG?e.RG.cbp:NaN,
    e=>e.X?e.X.oi[0]-e.X.oi[3]:NaN,e=>e.X?e.X.ga[0]-e.X.ga[3]:NaN,AGf(a=>a.w24.bigImb),AGf(a=>a.w24.bigImb-a.w24.smImb),e=>e.KR?e.KR.share:NaN,e=>e.X?e.X.tp[0]:NaN].map(fn=>RS.xter(E,fn));
  /* 표 4: 미리 담기 묶음 */
  const c=RS.P.c,np=(c,r)=>c.inPump[r]===0,pp6=(c,r)=>np(c,r)&&c.q_dd90[r]===0&&c.sz3[r]===0,nn=(v,t)=>fin(v)?t:null;
  T.q=[np,(c,r)=>np(c,r)&&c.x_ga[r]>=.71,(c,r)=>np(c,r)&&c.x_ga[r]<.5,pp6,(c,r)=>pp6(c,r)&&c.x_ga[r]>=.71,(c,r)=>pp6(c,r)&&c.x_ga[r]<.65,(c,r)=>np(c,r)&&c.x_div[r]>=.1,(c,r)=>np(c,r)&&c.x_dtp7[r]>=.05,(c,r)=>np(c,r)&&c.x_dtp7[r]>=.05&&c.x_dga7[r]<=-.03,
    (c,r)=>nn(c.x_boi1[r],np(c,r)&&Math.abs(c.r1[r])<=.03&&c.x_boi1[r]>=Math.log(1.08)),(c,r)=>nn(c.x_boi7[r],np(c,r)&&Math.abs(c.r7[r])<=.05&&c.x_boi7[r]>=Math.log(1.2)),
    (c,r)=>nn(c.k_vr1[r],np(c,r)),(c,r)=>nn(c.k_vr1[r],np(c,r)&&c.k_vr1[r]>=Math.log(3)&&Math.abs(c.r1[r])<=.05),(c,r)=>nn(c.k_share[r],np(c,r)&&c.k_share[r]>=.23),(c,r)=>nn(c.k_prem[r],np(c,r)&&c.k_prem[r]<=-.01),(c,r)=>nn(c.k_prem[r],np(c,r)&&c.k_prem[r]>=.01)].map(f=>RS.xppn(f));
  /* 매일 5등분: 7일 안 급등 신호 비율과 거래당 결과 [1분위..5분위, 5−1 차이, t, 앞 차이, 뒤 차이] */
  const PSn=(c,r)=>c.PS[r]-c.PSf[r]-.0015,xq=(f,y)=>{const z=RS.xs(f,y,{filt:np});return z.q?[...z.q,z.sp.m,z.sp.t,z.sp.a,z.sp.b]:null};
  T.x={};for(const k of ['x_ga','x_div','x_boi1','k_vr1','k_share','k_prem'])T.x[k]=[xq(k,'pm7'),xq(k,PSn)];
  /* 같은 주 안에서 섞어 본 우연 확률 */
  const D1=F(E,e=>fin(dv(e))),D2=F(E2,e=>fin(dv(e))),S1=F(E,e=>fin(sc(e))),S2=F(E2,e=>fin(sc(e)));
  T.m={dvSd20:RS.xperm(D2,Sd,e=>dv(e)<=0),dvSd:RS.xperm(D1,Sd,e=>dv(e)<=0),dvLn20:RS.xperm(D2,Ln,e=>dv(e)>.1),dvLn:RS.xperm(D1,Ln,e=>dv(e)>.1),gbSn:RS.xperm(F(E,e=>fin(gb(e))),Sn,e=>gb(e)>=.6),pr24:RS.xperm24(F(E,e=>fin(pr(e))),e=>pr(e)>=.01),
    bsSn:RS.xperm(F(E,e=>fin(bs(e))),Sn,e=>bs(e)>=.12),smSn:RS.xperm(F(E,e=>fin(sm(e))),Sn,e=>sm(e)<0),hsSd:RS.xperm(E,Sd,hs),
    scLn:RS.xperm(S1,Ln,e=>sc(e)<=-2),scSd:RS.xperm(S1,Sd,e=>sc(e)>=2),scLn20:RS.xperm(S2,Ln,e=>sc(e)<=-2),scSd20:RS.xperm(S2,Sd,e=>sc(e)>=2)};
  RS._XT=T;return T};
RS.xck=s=>{let h=7;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%1000000007;return h};
/* 한 번에: 파일 붙이기 → (처음이면 받기) → 붙이기 → 표 */
RS.xrun=async function(){const a=await RS.xattach();if(!(await RS.xcget('byr/all'))||!(await RS.xcget('bte/all'))||!(await RS.xcget('btd/USDT')))await RS.xfetch();else if(!RS.RG)await RS.rgGet();const b=await RS.xkr();const T=RS.xtables();const s=JSON.stringify(T);return {attach:a,kr:b,len:s.length,ck:RS.xck(s)}};
})();
