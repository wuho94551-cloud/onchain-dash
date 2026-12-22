/* ==== 거래소끼리 가격 차 ==== common.js 다음에 불러요 (OD.XGAP).
   갭 찾기의 '거래소끼리'와 홈의 '거래소 갭' 칸이 같은 시세와 같은 기준을 쓰게 여기 모았어요.
   이름만 같은 다른 코인은 가격 기록으로 걸러요: 두 거래소의 하루 종가를 200일까지 맞춰 봐서, 5% 안으로 붙어 있던 날이 충분하면 같은 코인.
   (2026-12-22 저녁 실제 시세: 10% 넘게 벌어진 10개 중 INIT·FLUX·KAVA 등 8개는 같은 코인, 2개는 값이 7만 배 넘게 다른 이름만 같은 코인이었어요) */
(function(){
const LS={get:(k,d)=>{try{return JSON.parse(localStorage.getItem(k))??d}catch(e){return d}},set:(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const netMsg=e=>e&&e.timeout?e.message:e&&e.code===429?'요청 제한에 걸렸어요':e instanceof TypeError?OD.NETMSG:(e&&e.message)||String(e);
const XN={binance:'바이낸스',okx:'OKX',bybit:'Bybit',gate:'게이트',bitget:'비트겟',kucoin:'쿠코인',upbit:'업비트',bithumb:'빗썸'};
/* ---- 워커 중계: 쿠코인(그리고 브라우저에서 막히면 비트겟)은 폰 알림 워커가 대신 읽어요 ---- */
async function wcx(ex,q,sym){const w=OD.workerCfg();if(!w)throw new Error('폰 알림 워커를 연결하면 더해요');
  const r=await OD.tfetch(w.url.replace(/\/+$/,'')+`/cx?ex=${ex}&${q}=1${sym?'&sym='+encodeURIComponent(sym):''}`,{headers:{'x-key':w.key}},25000),t=await r.text();let o={};try{o=JSON.parse(t)}catch(e){}
  if(!r.ok){const m=o.error||t.replace(/^오류:\s*/,'').slice(0,80)||('HTTP '+r.status);throw new Error(ex!=='kucoin'&&/ex=kucoin/.test(m)||/all=1 또는 tk=1/.test(m)?'워커 코드를 새 버전으로 다시 붙여 넣으면 더해요':m)}
  return o}
/* ---- 시세: [거래소 기호, 최근가, 매수 호가, 매도 호가, 24시간 거래대금(달러), 마지막 체결·갱신 시각(ms, 주는 곳만)].
   light는 홈에서 쓰는 가벼운 방법: 바이낸스는 호가만 있는 작은 목록(거래대금은 null, 멈춘 마켓은 호가가 비어 있음), 업비트는 5분 안에 받아 둔 값 ---- */
const XT={
  binance:async light=>light?(await OD.fjson('https://data-api.binance.vision/api/v3/ticker/bookTicker')).filter(x=>/USDT$/.test(x.symbol)&&+x.bidPrice>0&&+x.askPrice>0).map(x=>[x.symbol.slice(0,-4),(+x.bidPrice+ +x.askPrice)/2,+x.bidPrice,+x.askPrice,null])
    :(await OD.fjson('https://data-api.binance.vision/api/v3/ticker/24hr')).filter(x=>/USDT$/.test(x.symbol)&&+x.count>0).map(x=>[x.symbol.slice(0,-4),+x.lastPrice,+x.bidPrice,+x.askPrice,+x.quoteVolume,+x.closeTime||null]),
  okx:async()=>((await OD.fjson('https://www.okx.com/api/v5/market/tickers?instType=SPOT')).data||[]).filter(x=>/-USDT$/.test(x.instId)).map(x=>[x.instId.slice(0,-5),+x.last,+x.bidPx,+x.askPx,+x.volCcy24h,+x.ts||null]),
  bybit:async()=>((await OD.fjson('https://api.bybit.com/v5/market/tickers?category=spot')).result?.list||[]).filter(x=>/USDT$/.test(x.symbol)).map(x=>[x.symbol.slice(0,-4),+x.lastPrice,+x.bid1Price,+x.ask1Price,+x.turnover24h]),
  gate:async()=>(await OD.fjson('https://api.gateio.ws/api/v4/spot/tickers')).filter(x=>/_USDT$/.test(x.currency_pair)).map(x=>[x.currency_pair.slice(0,-5),+x.last,+x.highest_bid,+x.lowest_ask,+x.quote_volume]),
  bitget:async()=>{try{const d=await OD.fjson('https://api.bitget.com/api/v2/spot/market/tickers');if(d.code!=='00000')throw new Error(d.msg||'응답 오류');
      return (d.data||[]).filter(x=>/USDT$/.test(x.symbol)).map(x=>[x.symbol.slice(0,-4),+x.lastPr,+x.bidPr,+x.askPr,+x.usdtVolume||+x.quoteVolume,+x.ts||null])}
    catch(e){if(!OD.workerCfg())throw new Error(netMsg(e));return (await wcx('bitget','tk')).tk||[]}},
  kucoin:async()=>(await wcx('kucoin','tk')).tk||[],
  upbit:async light=>upRows((await OD.upbitAll(light?5*6e4:15e3)).m),
  bithumb:async()=>{const D=(await OD.fjson('https://api.bithumb.com/public/ticker/ALL_KRW')).data||{},u=+D.USDT?.closing_price;if(!(u>0))throw new Error('테더 원화 가격이 없어요');
    return Object.entries(D).filter(([k,v])=>k!=='date'&&k!=='USDT'&&v&&+v.closing_price>0).map(([k,v])=>[k,+v.closing_price/u,null,null,+v.acc_trade_value_24H/u])}};
function upRows(M){const u=M.USDT?.[0];if(!(u>0))throw new Error('테더 원화 가격이 없어요');return Object.entries(M).filter(([k])=>k!=='USDT').map(([k,x])=>[k,x[0]/u,null,null,x[2]/u,x[3]||null])}
/* 1000SATS처럼 배수가 붙은 마켓은 1개 가격으로 */
const unit=s=>{const m=s.match(/^(1000000|100000|10000|1000|1M)(?=[A-Z])/);return m?[s.slice(m[1].length),m[1]==='1M'?1e6:+m[1]]:[s,1]};
const skipSym=s=>s==='USDT'||s==='USD'||OD.isStable(s)||/\d[LS]$/.test(s);
/* 호가를 주는 거래소: 매수·매도 호가가 둘 다 비었거나 마지막 체결·갱신이 3시간 넘게 지난 마켓은 거래가 멈춘 것으로 보고 빼요 (바이낸스는 멈춘 마켓도 목록에 남아 있어요).
   업비트는 호가 없이 최근 체결가만 주니 12시간을 기준으로 해요 */
const XB=new Set(['binance','okx','bybit','gate','bitget','kucoin']),STALE={upbit:12*36e5},STALE0=3*36e5;
/* 받은 시세 줄을 같은 모양으로. {o:[{s 코인, rs 거래소 기호, mu 배수, p, b 매수 호가, a 매도 호가, v, book, ts}], n 멈춘 마켓 수} */
function clean(x,rows){const o=[],now=Date.now(),book=XB.has(x);let n=0;
  for(const [raw,p,bb,aa,v,ts] of rows){const R=String(raw||'').toUpperCase();if(!/^[A-Z0-9]{1,20}$/.test(R)||!(p>0))continue;const [s,m]=unit(R);if(skipSym(s))continue;
    if(book&&!(bb>0)&&!(aa>0)||ts>0&&now-ts>(STALE[x]||STALE0)){n++;continue}
    o.push({s,rs:R,mu:m,p:p/m,b:bb>0?bb/m:null,a:aa>0?aa/m:null,v:v==null?null:v>0?v:0,book,ts:ts>0?ts:null})}return{o,n}}
const group=T=>{const by=new Map();for(const [x,L] of Object.entries(T))for(const q of L){const a=by.get(q.s)||by.set(q.s,[]).get(q.s);if(!a.some(y=>y.x===x))a.push({x,...q})}return by};
/* 싼 곳에서는 매도 호가에 사고 비싼 곳에서는 매수 호가에 판다고 봐요. 원화 마켓은 최근 체결가 */
const xBuy=q=>q.book?q.a:q.p,xSell=q=>q.book?q.b:q.p;

/* ---- 하루 종가 200일: Map(날짜 번호 → 달러 가격). 쿠코인은 브라우저에서 못 읽어서 빼요. 원화는 그날 빗썸 테더 가격으로 나눠요 ---- */
const dn=t=>Math.round(t/864e5),kd=k=>[dn(Date.parse(k.candle_date_time_kst.slice(0,10)+'T00:00:00Z')),+k.trade_price];
const won=async L=>{const U=await usdt();return L.map(k=>{const [d,p]=kd(k);return[d,p/U.get(d)]})};
let UP=null;const usdt=()=>UP||(UP=OD.fjson('https://api.bithumb.com/v1/candles/days?market=KRW-USDT&count=200').then(L=>new Map(L.map(kd))).catch(e=>{UP=null;throw e}));
const XD={
  binance:async s=>(await OD.fjson(`https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=1d&limit=200`)).map(k=>[dn(k[0]),+k[4]]),
  okx:async s=>((await OD.fjson(`https://www.okx.com/api/v5/market/candles?instId=${s}-USDT&bar=1Dutc&limit=200`)).data||[]).map(k=>[dn(+k[0]),+k[4]]),
  bybit:async s=>((await OD.fjson(`https://api.bybit.com/v5/market/kline?category=spot&symbol=${s}USDT&interval=D&limit=200`)).result?.list||[]).map(k=>[dn(+k[0]),+k[4]]),
  gate:async s=>(await OD.fjson(`https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${s}_USDT&interval=1d&limit=200`)).map(k=>[dn(k[0]*1e3),+k[2]]),
  bitget:async s=>((await OD.fjson(`https://api.bitget.com/api/v2/spot/market/candles?symbol=${s}USDT&granularity=1Dutc&limit=200`)).data||[]).map(k=>[dn(+k[0]),+k[4]]),
  upbit:async s=>{await OD.upbitSlot();return won(await OD.fjson(`https://api.upbit.com/v1/candles/days?market=KRW-${s}&count=200`))},
  bithumb:async s=>won(await OD.fjson(`https://api.bithumb.com/v1/candles/days?market=KRW-${s}&count=200`))};
const DC=new Map();
const days=q=>{const k=q.x+':'+q.rs;if(!DC.has(k))DC.set(k,XD[q.x](q.rs).then(L=>new Map(L.map(([d,p])=>[d,p/q.mu]))).catch(e=>{DC.delete(k);throw e}));return DC.get(k)};

/* ---- 같은 코인인지 (od-xsame): "코인:거래소:거래소" → {v s 같음 | d 다름 | u 모름(상장한 지 10일 안 됨), t 본 때(초), n 견준 날, m 5% 안으로 붙어 있던 날, l 마지막으로 붙어 있던 날짜 번호}.
   같음·모름은 하루에 한 번, 다름은 30일에 한 번 다시 봐요 ---- */
const SK='od-xsame',TTL={s:20*3600,u:20*3600,d:30*86400},pid=(s,a,b)=>s+':'+[a,b].sort().join(':');let SM=null;
const seen=(s,a,b)=>{SM=SM||LS.get(SK,{});const r=SM[pid(s,a,b)];return r&&Date.now()/1e3-r.t<TTL[r.v]?r:null};
addEventListener('storage',e=>{if(e.key===SK)SM=null});
/* 요청 없이 아는 것만. 이 짝을 직접 안 봤어도, 지금 값이 3% 안으로 같은 거래소의 짝을 봤으면 그 결과를 써요 (V = 그 코인의 거래소별 시세) */
function sameGet(s,C,X,V){const d=seen(s,C.x,X.x);if(d)return d;const near=a=>V.filter(q=>Math.abs(q.p/a.p-1)<=.03);
  for(const a of near(C))for(const b of near(X)){const r=seen(s,a.x,b.x);if(r&&r.v!=='u')return r}return null}
async function same(s,C,X,V){const c=sameGet(s,C,X,V);if(c)return c;const [A,B]=await Promise.all([days(C),days(X)]);let n=0,m=0,l=0;
  for(const [d,p] of A){const q=B.get(d);if(!(p>0&&q>0))continue;n++;if(Math.abs(q/p-1)<=.05){m++;if(d>l)l=d}}
  const r={v:n<10?'u':m>=10&&m>=n*.15?'s':'d',t:Math.floor(Date.now()/1e3),n,m,l};SM=LS.get(SK,{});SM[pid(s,C.x,X.x)]=r;
  SM=Object.fromEntries(Object.entries(SM).sort((a,b)=>b[1].t-a[1].t).slice(0,300));LS.set(SK,SM);return r}
/* 며칠째 벌어져 있나: 오늘 벌어졌으면 1 */
const nth=l=>Math.max(1,Math.floor(Date.now()/864e5)-l),nthTxt=l=>{const d=nth(l);return d<=1?'오늘 벌어짐':d>=190?'반년 넘게 벌어짐':d+'일째 벌어짐'};

/* ---- 크게 벌어진 코인 고르기 (od-xgap): 두 곳 모두 하루 거래대금 5만 달러 이상, 10% 넘게 벌어짐, 같은 코인.
   10배 넘게 다르면 보나 마나 이름만 같은 코인이라 뺌. 업비트 하루 봉은 10초에 1번만 받을 수 있어서, 업비트 말고 비슷하게 벌어진 짝이 있으면 그쪽을 보고,
   업비트만 벌어진 코인은 나머지를 먼저 알린 뒤 한 번에 두 개까지만 새로 봐요. 결과가 나올 때마다 'od-xgap'을 알려요 ---- */
const GMIN=10,GMAX=900,VMIN=5e4,NEW=14,PEN={okx:.3,bybit:.3,gate:.6,bitget:.6,bithumb:1.5,upbit:3};/* PEN: 비슷하게 벌어진 짝이 여럿이면 바이낸스처럼 큰 곳을 앞에 (%p) */
const thin=async q=>q.v==null&&q.x==='binance'?+(await OD.memo('xg-v-'+q.rs,30*6e4,()=>OD.fjson(`https://data-api.binance.vision/api/v3/ticker/24hr?symbol=${q.rs}USDT`).then(d=>+d.quoteVolume||0)))<VMIN:false;
async function pick(by,ex,miss=[]){const W=[],L=[],late=[],U=p=>p.C.x==='upbit'||p.X.x==='upbit',w=p=>p.g-(PEN[p.C.x]||0)-(PEN[p.X.x]||0),t=Date.now();let i=0,o=null;
  for(const [s,V] of by){const P=[],A=V.filter(q=>q.v==null||q.v>=VMIN);
    for(const C of A)for(const X of A){if(C.x===X.x||!XD[C.x]||!XD[X.x])continue;const pb=xBuy(C),ps=xSell(X),g=pb>0&&ps>0?(ps/pb-1)*100:0;if(g>=GMIN&&g<GMAX)P.push({C,X,g,pb,ps})}
    if(P.length)W.push({s,V,P:P.sort((a,b)=>w(b)-w(a)).slice(0,8)})}
  W.sort((a,b)=>b.P[0].g-a.P[0].g);
  const one=async({s,V,P},wait)=>{for(const p of P)try{if(!wait&&U(p)&&!sameGet(s,p.C,p.X,V)){late.push({s,V,P});return}
      const r=await same(s,p.C,p.X,V);if(r.v!=='s'||await thin(p.C)||await thin(p.X))continue;
      L.push({s,c:p.C.x,x:p.X.x,g:+p.g.toFixed(1),pc:+p.pb.toPrecision(5),px:+p.ps.toPrecision(5),l:r.l,n:r.n,m:r.m});return}catch(e){}};
  /* 2주 안에 벌어진 것을 위로 */
  const put=()=>{L.sort((a,b)=>(nth(b.l)<=NEW)-(nth(a.l)<=NEW)||b.g-a.g);LS.set('od-xgap',o={t,ex,miss,L:L.slice(0,15)});dispatchEvent(new Event('od-xgap'))};
  await Promise.all([1,2,3].map(async()=>{while(i<W.length&&i<40)await one(W[i++])}));put();
  for(const x of late.slice(0,2))await one(x,true);if(late.length)put();return o}
const last=()=>{const r=LS.get('od-xgap',null);return r&&Array.isArray(r.L)?r:null};
/* 홈에서 조용히 보기: maxAge 안의 결과가 있으면 요청하지 않아요. 네 곳 넘게 받지 못하면 지난 결과를 두고 5분 뒤 다시. phone이면 가장 큰 비트겟 목록을 빼요 */
let BUSY=null;
async function scan(maxAge,phone){const c=last();if(c&&Date.now()-c.t<maxAge)return c;if(BUSY)return BUSY;if((+LS.get('od-xgap-at',0)||0)>Date.now())return c;LS.set('od-xgap-at',Date.now()+6e4);
  BUSY=(async()=>{try{const T={},miss=[];await Promise.all(Object.keys(XT).filter(x=>x==='kucoin'?OD.workerCfg():!(phone&&x==='bitget')).map(x=>XT[x](true).then(r=>{T[x]=clean(x,r).o}).catch(()=>{miss.push(x)})));
      const ex=Object.keys(T);if(ex.length<4){LS.set('od-xgap-at',Date.now()+5*6e4);return c||{t:0,ex,miss,L:[]}}
      return await pick(group(T),ex,miss)}finally{BUSY=null}})();return BUSY}
OD.XGAP={XN,XT,XB,wcx,netMsg,upRows,clean,group,xBuy,xSell,sameGet,nth,nthTxt,pick,last,scan,GMIN,NEW};
})();
