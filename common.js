/* 온체인 데스크 공통: 종목 종류 구분 + 캔들/볼륨 프로파일 차트 창 */
(function(){
const LWC='https://unpkg.com/lightweight-charts@4.2.0/dist/lightweight-charts.standalone.production.js',LWCH='sha384-OK7vELvjHdhUFi31JYioPIcRHTROLdcDa6ZsNWgvgLaKj+9JqhU0Ad8g4wz3CXjA';/* 파일이 이 지문과 다르면 브라우저가 실행하지 않아요. 판을 올리면 지문도 바꿔야 해요 */
/* ---- 둘째 자물쇠 ----
   화면에 그리는 값은 언제나 esc로 감싸요. 한 곳이 빠져도 그 글자 속 코드가 저장해 둔 키를 읽지 못하게, 태그에 적힌 on…="" 코드는 이 사이트에서 아예 돌지 않게 해 둬요.
   그래서 단추와 그림의 동작은 태그에 적지 말고 addEventListener로 붙여야 해요 */
{const m=document.createElement('meta');m.httpEquiv='Content-Security-Policy';m.content="script-src-attr 'none'; object-src 'none'; frame-src 'none'; base-uri 'none'";document.head.appendChild(m)}
/* 못 받은 그림: 코인 그림은 다음 주소로, 그것도 안 되면 글자 배지로. 지갑의 토큰 그림은 자리만 비워요 */
document.addEventListener('error',e=>{const i=e.target;if(!i||i.tagName!=='IMG')return;
  if(i.matches('.od-ic')){if(i.dataset.alt){i.src=i.dataset.alt;i.dataset.alt='';return}const b=document.createElement('span');b.className='od-ic od-icb';b.style.cssText=i.style.cssText;b.style.fontSize=Math.round((parseFloat(i.style.width)||20)*.38)+'px';b.textContent=i.dataset.b||'';i.replaceWith(b)}
  else if(i.matches('.ic'))i.style.visibility='hidden'},true);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
/* ---- 저장 공간 ----
   브라우저는 이 주소에 5백만 글자쯤만 줘요 (차트 사이트와 나눠 써요). 꽉 차면 저장이 말없이 실패해서 기록이 사라지니, 다시 받으면 되는 저장본을 비우고 한 번 더 해 본 뒤 그래도 안 되면 알려요 ---- */
const ROOM=/^(od-snap:|od-last:|cg:|od-gapfind-last2$|od-os-h4$|od-bin-syms$|od-unlock-sum$|od-flow$|od-xgap$|od-bu-snap$|od-icons$|kimp-names$)/;let fullAt=0;
{const P=Storage.prototype,put=P.setItem;P.setItem=function(k,v){try{return put.call(this,k,v)}catch(e){if(this!==localStorage||ROOM.test(k)||!/quota/i.test(e.name+e.message))throw e;
  for(const x of Object.keys(localStorage))if(ROOM.test(x))localStorage.removeItem(x);
  try{return put.call(this,k,v)}catch(e2){if(Date.now()-fullAt>36e5){fullAt=Date.now();toast('저장 공간이 꽉 찼어요','방금 것은 저장하지 못했어요. ⇄에서 파일로 저장해 두고 오래된 기록을 지워 주세요')}throw e2}}}}
/* 이 기기에 남기는 기록 수. 넘으면 오래된 것부터 빠져요. 후보 기록은 하루 20~30건이라 반 년 넘게 담겨요 */
const CAP={'od-cand-log':5000,'od-cand-xlog':5000,'od-siglog':2000,'od-os-log':2000,'od-ul-log':2000,'od-rb-log':500};
/* ---- 바이낸스 요청 한도와 거절 ----
   바이낸스는 인터넷 주소 하나가 1분 동안 보낼 수 있는 양을 정해 둬요 (선물 2,400, 현물 6,000. 요청마다 무게가 달라요).
   같은 인터넷을 쓰는 모든 탭·기기·프로그램이 그 한도를 나눠 써요. 그래서:
   1) 보낸 양을 lcx:rl:호스트 = [[초, 무게], …] (최근 61초)에 적고, 한도에 닿기 전에 잠깐 기다렸다가 보내요.
      같은 주소의 차트 사이트도 이 기록과 쉬는 시각(lcx:cool:호스트), 살살 보내는 시각(lcx:ease:호스트)을 같은 모양으로 써요. 모양을 바꾸면 안 돼요.
   2) 그래도 거절(429)이나 차단(418)을 받으면 모든 탭이 쉬어요. 계속 보내면 차단이 길어지기 때문이에요.
      풀리면 요청 하나로 먼저 확인하고, 'od-bin-up'을 알려서 화면이 스스로 다시 받아요.
   막힌 동안 다른 거래소 값을 말없이 대신 보여주지 않아요 ---- */
const BINRE=/^https:\/\/(f?api\d*|dapi)\.binance\.com\//,BINF='fapi.binance.com',BINS='api.binance.com';
const BINLIM={[BINF]:[2400,1800,1400],[BINS]:[6000,4500,3500]};/* [바이낸스 한도, 보통 때 쓰는 선, 숨은 탭과 목록을 길게 훑는 탭이 쓰는 선] */
const binHost=u=>{const m=BINRE.exec(u);return!m?'':m[1][0]==='f'?BINF:m[1][0]==='a'?BINS:'dapi.binance.com'},binKey=h=>h===BINF?'od-bin-block':'od-bin-block:'+h;
/* 요청 무게 (바이낸스 문서 2026-12-22) */
function binW(u){let x;try{x=new URL(u)}catch(e){return 1}const p=x.pathname,q=x.searchParams,one=q.has('symbol'),sp=x.host[0]==='a',n=+q.get('limit')||0,is=e=>p.endsWith(e);
  if(/[kK]lines$/.test(p)){const l=n||500;return sp?2:l<100?1:l<500?2:l<=1000?5:10}
  if(is('/ticker/24hr'))return one?(sp?2:1):sp?80:40;if(is('/ticker/price'))return one?(sp?2:1):sp?4:2;if(is('/ticker/bookTicker'))return one?2:sp?4:5;
  if(is('/premiumIndex'))return one?1:10;if(is('/aggTrades'))return sp?4:20;if(is('/exchangeInfo'))return sp?20:1;
  if(is('/depth')){const l=n||(sp?100:500);return sp?(l<=100?5:l<=500?25:l<=1000?50:250):l<=50?2:l<=100?5:l<=500?10:20}
  return 1}
const binLog=h=>{const n=Math.floor(Date.now()/1e3),L=LS.get('lcx:rl:'+h,[]);return Array.isArray(L)?L.filter(x=>Array.isArray(x)&&n-x[0]<61&&x[0]-n<5):[]};
const binUsed=(h=BINF)=>binLog(h).reduce((s,x)=>s+(+x[1]||0),0);
const BINME={};/* 이 탭이 최근 61초에 쓴 양 */
function binSpend(h,w){const n=Math.floor(Date.now()/1e3),add=L=>{const z=L[L.length-1];if(z&&z[0]===n)z[1]+=w;else L.push([n,w]);return L};LS.set('lcx:rl:'+h,add(binLog(h)));BINME[h]=add((BINME[h]||[]).filter(x=>n-x[0]<61))}
/* 혼자 최근 1분에 한도의 40%를 쓴 탭은 길게 훑는 중이라 다른 화면 몫을 남겨요. 거절된 뒤 15분은 60%만 */
const binCap=h=>{const n=Math.floor(Date.now()/1e3),me=(BINME[h]||[]).reduce((s,x)=>s+(n-x[0]<61?x[1]:0),0);return BINLIM[h][document.hidden||me>BINLIM[h][0]*.4?2:1]*((+LS.get('lcx:ease:'+h,0)||0)>Date.now()?.6:1)};
function binBlock(h=BINF){const n=Date.now(),b=LS.get(binKey(h),null),own=b&&b.until>n?b:null,c=+LS.get('lcx:cool:'+h,0)||0;
  return c>n&&c<n+3*864e5&&!(own&&own.until>=c)?{until:c,code:429,n:1}:own}
function binBlockMsg(b){return`바이낸스가 요청을 잠시 막았어요. ${new Date(b.until).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})}쯤 풀리면 알아서 다시 받아요`}
const binErr=(b,h=BINF)=>Object.assign(new Error(binBlockMsg(b)),{binBlock:true,status:b.code,host:h});
/* 거절을 받음: 429는 65초(10분 안에 또 막히면 두 배씩, 5분까지), 418은 바이낸스가 알려준 시각까지(없으면 15분부터) */
function binHit(h,r){const now=Date.now(),ban=r.status===418,pv=LS.get(binKey(h),null),live=pv&&pv.until>now;
  if(live&&(!ban||pv.code===418))return Promise.resolve();/* 같은 순간에 온 거절 여러 개는 한 번으로 셈. 쉬는 중에 온 차단(418)은 더 길어서 새로 적음 */
  const n=!live&&pv&&now-pv.until<10*60e3?(pv.n||1)+1:1,b={until:now+(ban?Math.min(4*36e5,15*60e3*2**(n-1)):Math.min(5*60e3,65e3*2**(n-1))),code:r.status,n,at:now,u:binUsed(h)};
  /* 차트 사이트에 알리는 쉬는 시각(lcx:cool)은 풀리는 시각이 정해진 뒤에 적음 */
  const put=tell=>{LS.set(binKey(h),b);const c=ban?b.until:Math.min(b.until,now+65e3);if(tell&&c>(+LS.get('lcx:cool:'+h,0)||0))LS.set('lcx:cool:'+h,c);LS.set('lcx:ease:'+h,b.until+15*60e3);binBanner()};put(!ban);
  return ban?r.clone().text().then(t=>{const m=/until (\d{12,14})/.exec(t);if(m&&+m[1]>Date.now())b.until=Math.min(+m[1]+3e3,now+3*864e5)}).catch(()=>{}).then(()=>put(true)):Promise.resolve()}
/* 차례 기다리기: 한도에 닿으면 자리가 날 때까지, 막 풀린 뒤에는 첫 요청이 통과할 때까지 */
const BINQ={},BINPR={};
function binSlot(u,sig){const h=binHost(u);if(/\/(time|ping)$/.test(u.split('?')[0])){const b=binBlock(h);return b?Promise.reject(binErr(b,h)):Promise.resolve({h})}
  return new Promise((ok,no)=>{(BINQ[h]=BINQ[h]||[]).push({w:binW(u),t:Date.now(),sig,ok,no});binPump(h)})}
async function binPump(h){const Q=BINQ[h];if(Q.on)return;Q.on=1;
  try{while(Q.length){const x=Q[0],b=binBlock(h),lim=BINLIM[h],now=Date.now();x.at=x.at||now;/* 맨 앞에 선 시각 */
      if(x.sig&&x.sig.aborted){Q.shift();x.no(new DOMException('Aborted','AbortError'));continue}
      if(b){Q.shift();x.no(binErr(b,h));continue}
      const pv=LS.get(binKey(h),null),first=!!(pv&&!pv.ok&&now-pv.until<10*60e3),used=lim?binUsed(h):0;
      if(!(first&&now-(BINPR[h]||0)<10e3)&&(!used||used+x.w<=binCap(h)||now-x.at>3*60e3)){Q.shift();if(lim)binSpend(h,x.w);if(first)BINPR[h]=now;x.ok({h,first});continue}
      if(now-x.t>4e3)binSlow(true);
      await new Promise(r=>setTimeout(r,250+Math.random()*250))}}
  finally{Q.on=0;binSlow(false)}}
function binDone(tk,ok){if(!tk||!tk.first)return;BINPR[tk.h]=0;if(!ok)return;const pv=LS.get(binKey(tk.h),null);if(pv&&pv.until<=Date.now()){pv.ok=1;LS.set(binKey(tk.h),pv)}}
/* 막혔으면 풀릴 때까지 기다렸다가 이어서. 5분 넘게 막히면 그만둬요 */
async function binWait(h=BINF,max=5*60e3+5e3){for(;;){const b=binBlock(h),w=b?b.until-Date.now():0;if(!b)return true;if(w>max)return false;await new Promise(r=>setTimeout(r,Math.min(w+200+Math.random()*800,30e3)))}}
async function binTry(fn,n=3,onWait){for(;;){try{return await fn()}catch(e){if(!e||!e.binBlock||n--<=0)throw e;if(onWait)onWait();if(!await binWait(e.host))throw e}}}
/* 노란 띠(막힘)와 작은 안내(한도에 맞춰 천천히). 띠가 사라질 때 'od-bin-up' */
function binBanner(){const at=()=>binBlock()||binBlock(BINS);let el=document.getElementById('od-blk');if(!at()){if(el){el.remove();binUp()}return}if(el)return;
  el=document.createElement('div');el.id='od-blk';el.style.cssText='position:sticky;top:0;z-index:45;background:var(--actbg);color:var(--ink);border-bottom:1px solid var(--act);font-size:14px;line-height:1.5;padding:8px 14px;text-align:center';
  el.innerHTML='<span role="status">바이낸스가 요청이 많다고 잠시 막았어요.</span> <b aria-hidden="true"></b> 풀리면 알아서 다시 받아요. 그때까지 바이낸스 숫자는 비어 있거나 막히기 전 값이에요. 계정이나 거래와는 상관없어요. <button type="button" style="background:none;border:0;padding:3px 6px;margin:-3px 0;min-height:0;font:inherit;color:inherit;text-decoration:underline;cursor:pointer">자세히</button>';
  el.querySelector('button').onclick=e=>{e.stopPropagation();openNet()};(document.body||document.documentElement).prepend(el);
  (function tick(){const b=at();if(!b||!el.isConnected)return binBanner();const s=Math.ceil((b.until-Date.now())/1e3);el.querySelector('b').textContent=s<=120?s+'초 뒤':new Date(b.until).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+'에';setTimeout(tick,s<=121?1000:15e3)})()}
function binUp(){const go=()=>setTimeout(()=>{if(!binBlock())window.dispatchEvent(new Event('od-bin-up'))},200+Math.random()*1200);if(!document.hidden)return go();
  const on=()=>{if(document.hidden)return;document.removeEventListener('visibilitychange',on);go()};document.addEventListener('visibilitychange',on)}
let BINSL=0;function binSlow(on){let el=document.getElementById('od-slow');if(!on){if(el&&!BINSL)BINSL=setTimeout(()=>{BINSL=0;document.getElementById('od-slow')?.remove()},3000);return}clearTimeout(BINSL);BINSL=0;if(el||!document.body)return;
  el=document.createElement('div');el.id='od-slow';el.setAttribute('role','status');el.style.cssText='position:fixed;left:12px;bottom:12px;z-index:44;max-width:calc(100vw - 24px);background:var(--bg);color:var(--ink);border:1px solid var(--line);font-size:13px;padding:7px 11px';
  el.textContent='바이낸스 1분 한도에 맞춰 천천히 받는 중이에요';document.body.appendChild(el)}
(()=>{const of=window.fetch;if(!of||of.__od)return;
  const f=function(u,o){const U=String(u&&u.url||u),h=binHost(U);if(!h)return of.apply(this,arguments);
    return(o&&o.odSlot?Promise.resolve(o.odSlot):binSlot(U,o&&o.signal)).then(tk=>of.call(window,u,o).then(async r=>{const no=r.status===429||r.status===418;if(no)await binHit(h,r);binDone(tk,!no);return r},e=>{binDone(tk,false);throw e}))};
  f.__od=1;window.fetch=f;
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',binBanner);else binBanner();
  addEventListener('storage',e=>{if(/^(od-bin-block|lcx:cool:)/.test(e.key||''))binBanner()})})();
async function j(u){const r=await fetch(u);if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}
/* ---- 업비트 원화 시세: 업비트는 브라우저(Origin 헤더) 시세 요청을 10초에 1번만 받아요.
   그래서 모든 화면·탭이 여기 한 곳에서 받고, 받은 값을 이 기기에 두고 같이 써요 ---- */
const UPB_GAP=10500;let UPB_MEM=null,UPB_P=null,UPB_Q=Promise.resolve();
function upbRead(){try{return JSON.parse(localStorage.getItem('od-upb')||'null')}catch(e){return null}}
function upbCache(){const c=upbRead();if(c&&(!UPB_MEM||c.t>UPB_MEM.t))UPB_MEM=c;return UPB_MEM}
/* 다른 업비트 시세 요청(마켓 목록·호가 등)도 이 차례를 기다린 뒤 보내요 */
function upbitSlot(){const go=UPB_Q.then(async()=>{for(;;){const at=+localStorage.getItem('od-upb-at')||0,w=at+UPB_GAP-Date.now();if(w<=0)break;await new Promise(r=>setTimeout(r,Math.min(w,UPB_GAP)))}
  try{localStorage.setItem('od-upb-at',String(Date.now()))}catch(e){}});UPB_Q=go.catch(()=>{});return go}
function upbitHold(ms){try{localStorage.setItem('od-upb-at',String(Date.now()+ms))}catch(e){}}
/* maxAge 안에 받은 값이 있으면 요청 없이 그 값을 줘요. 결과: {t, m:{BTC:[가격, 24시간 %, 24시간 거래대금, 체결 시각]}} */
async function upbitAll(maxAge=10e3){const c=upbCache();if(c&&Date.now()-c.t<maxAge)return c;if(UPB_P)return UPB_P;
  UPB_P=(async()=>{try{await upbitSlot();const c2=upbCache();if(c2&&Date.now()-c2.t<maxAge)return c2;
    const r=await fetch('https://api.upbit.com/v1/ticker/all?quote_currencies=KRW',{cache:'no-store'});
    if(r.status===429){upbitHold(20e3);const e=new Error('429');e.code=429;throw e}
    if(!r.ok)throw new Error('HTTP '+r.status);const a=await r.json(),m={};for(const x of a)m[x.market.slice(4)]=[x.trade_price,x.signed_change_rate*100,x.acc_trade_price_24h,+x.trade_timestamp||null];
    const o={t:Date.now(),m};UPB_MEM=o;try{localStorage.setItem('od-upb',JSON.stringify(o))}catch(e){}return o}finally{UPB_P=null}})();
  return UPB_P}
/* 받은 지 maxAge 안이면 오래된 값이라도 돌려줘요 (요청 제한일 때 화면을 비우지 않으려고) */
async function upbitAny(maxAge=10e3,stale=10*60e3){try{return await upbitAll(maxAge)}catch(e){const c=upbCache();if(c&&Date.now()-c.t<stale)return c;throw e}}

/* ---- 종류 ---- */
const KIND={'':'코인',innovation:'코인',stock:'주식',ETF:'ETF',commodity:'원자재',forex:'외환'};
const KINDS=['코인','주식','ETF','원자재','외환'];
let typeMap=null;
async function loadTypes(){
  if(typeMap)return typeMap;
  try{const c=sessionStorage.getItem('od-types');if(c){typeMap=new Map(JSON.parse(c));return typeMap}}catch(e){}
  typeMap=new Map();
  try{let cur='';do{const r=await j('https://api.bybit.com/v5/market/instruments-info?category=linear&limit=1000'+(cur?'&cursor='+encodeURIComponent(cur):''));
      for(const x of r.result.list)typeMap.set(x.symbol,KIND[x.symbolType]??'코인');cur=r.result.nextPageCursor}while(cur);
    try{sessionStorage.setItem('od-types',JSON.stringify([...typeMap]))}catch(e){}}catch(e){}
  return typeMap;
}
const kindOf=sym=>(typeMap&&typeMap.get(sym))||'코인';


/* ---- 우측 상단 알림 팝업 (3초 뒤 사라짐, 열린 다른 탭에도 표시) ---- */
const tcss=`.od-toasts{position:fixed;top:64px;right:14px;z-index:60;display:flex;flex-direction:column;gap:8px;width:min(320px,calc(100vw - 28px));pointer-events:none}
.od-toast{white-space:pre-line;pointer-events:auto;background:var(--bg);color:var(--ink);border:1px solid var(--line);border-left:3px solid var(--ink);box-shadow:0 6px 20px rgba(0,0,0,.18);padding:10px 12px;font-family:var(--sans);font-size:13px;line-height:1.4;cursor:pointer;opacity:0;transform:translateX(16px);transition:opacity .25s,transform .25s}
.od-toast.in{opacity:1;transform:none}
.od-toast b{display:block;font-size:14px;font-weight:600;margin-bottom:2px}
.od-toast.B{border-left-color:var(--up)}.od-toast.S{border-left-color:var(--dn)}
.od-toast small{color:var(--mute);font-size:12px;float:right;font-family:var(--mono)}
.od-toast .x{float:right;margin:-6px -8px 0 4px;min-width:28px;min-height:28px;padding:0;background:transparent;color:var(--mute);border:0;font-size:13px;cursor:pointer}
@media(prefers-reduced-motion:reduce){.od-toast{transition:none}}`;
let tbox=null;
/* o.ring: 놓치면 안 되는 알림(새 상장, 알림선, 제한 시간). 안 보이는 탭에서는 다시 볼 때까지 기다렸다가 30초 보여 줘요. 그 사이 다른 탭에서 봤으면(od-ring-seen) 지워요 */
function toast(title,body='',o={}){
  if(!tbox){const s=document.createElement('style');s.textContent=tcss;document.head.appendChild(s);tbox=document.createElement('div');tbox.className='od-toasts';tbox.setAttribute('role','status');tbox.setAttribute('aria-live','polite');document.body.appendChild(tbox)}
  const t=document.createElement('div');t.className='od-toast '+(o.side||'');
  const at=o.t||Date.now(),d=new Date(at),tm=[d.getHours(),d.getMinutes(),d.getSeconds()].map(n=>String(n).padStart(2,'0')).join(':');
  t.innerHTML=`${o.ring?'<button type="button" class="x" aria-label="닫기">✕</button>':''}<small>${tm}${o.from?' · '+esc(o.from):''}</small><b>${esc(title)}</b>${body?esc(body):''}`;
  if(o.href)t.onclick=()=>{location.href=o.href};else t.onclick=()=>t.remove();
  if(o.ring)t.querySelector('.x').onclick=e=>{e.stopPropagation();t.remove()};
  tbox.prepend(t);while(tbox.children.length>4)tbox.lastChild.remove();
  requestAnimationFrame(()=>t.classList.add('in'));
  const show=()=>{if(o.ring)try{localStorage.setItem('od-ring-seen',at)}catch(e){}setTimeout(()=>{t.classList.remove('in');setTimeout(()=>t.remove(),300)},o.ms||(o.ring?30e3:3000))};
  if(o.ring&&document.hidden)document.addEventListener('visibilitychange',()=>(+localStorage.getItem('od-ring-seen')||0)>=at?t.remove():show(),{once:true});else show();
}
/* 소리: 이 탭을 한 번이라도 누른 적이 있어야 브라우저가 소리를 허락해요 */
let RCTX=null;const canBeep=()=>!navigator.userActivation||navigator.userActivation.hasBeenActive;
function beep(){try{RCTX=RCTX||new(window.AudioContext||window.webkitAudioContext)();const t=RCTX.currentTime;[[740,0],[990,.18]].forEach(([f,w])=>{const o=RCTX.createOscillator(),g=RCTX.createGain();o.frequency.value=f;g.gain.setValueAtTime(.08,t+w);g.gain.exponentialRampToValueAtTime(.0001,t+w+.35);o.connect(g).connect(RCTX.destination);o.start(t+w);o.stop(t+w+.35)})}catch(e){}}
/* 브라우저 알림: 켜 두었고 이 탭을 보고 있지 않을 때만. 휴대폰 크롬은 이 방법을 막아서 조용히 넘어가요 */
function sysNote(title,body,o){if(!('Notification'in window)||Notification.permission!=='granted'||document.hasFocus())return;
  try{const n=new Notification(title,{body,tag:title,icon:'./icon-180.png'});n.onclick=()=>{window.focus();n.close();if(o.href)location.href=o.href}}catch(e){}}
/* 알림 발생: 이 탭에 띄우고, 같은 사이트의 다른 열린 탭에도 전달. o.ring이면 소리와 브라우저 알림까지. 이 탭이 소리를 못 내면(rung 없음) 보이는 다른 탭이 내요 */
function notify(title,body='',o={}){const t=Date.now(),from=o.from||document.title.split(' · ')[0];if(o.ring){o={...o,rung:canBeep()?1:0};if(o.rung)beep();sysNote(title,body,o)}
  toast(title,body,{...o,t});pushHist({title,body,side:o.side||'',href:o.href||'',from,t});try{localStorage.setItem('od-alert',JSON.stringify({title,body,o:{...o,from},t}))}catch(e){}}
window.addEventListener('storage',e=>{if(e.key==='od-alerts')bellBadge();if(e.key==='od-fav'||e.key==='od-lines')dispatchEvent(new Event(e.key));if(e.key!=='od-alert'||!e.newValue)return;try{const a=JSON.parse(e.newValue);if(Date.now()-a.t<10e3){toast(a.title,a.body,{...a.o,t:a.t});if(a.o.ring&&!a.o.rung&&!document.hidden&&canBeep())beep()}}catch(x){}});



/* ---- 알림 기록함 ---- */
function pushHist(a){const h=LS.get('od-alerts',[]);h.unshift(a);LS.set('od-alerts',h.slice(0,50));bellBadge()}
function bellBadge(){const b=document.getElementById('od-bell');if(!b)return;const seen=LS.get('od-alerts-seen',0),n=LS.get('od-alerts',[]).filter(a=>a.t>seen).length;
  let g=b.querySelector('.badge');if(n){if(!g){g=document.createElement('span');g.className='badge';b.appendChild(g)}g.textContent=n>9?'9+':n}else if(g)g.remove()}
const shcss=`.od-sync{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.45);display:grid;place-items:center;padding:12px}
.od-sync .box{background:var(--bg);color:var(--ink);border:1px solid var(--ink);width:min(460px,100%);padding:14px 16px;font-family:var(--sans);font-size:14px;max-height:90vh;overflow:auto}
.od-sync header{display:flex;justify-content:space-between;align-items:center}.od-sync header b{font-size:16px}.od-sync header button{background:transparent;color:var(--ink);border:0;min-height:32px;font-size:16px}
.od-sync p{color:var(--mute);font-size:13px;margin:8px 0}.od-sync .h{display:block;margin:12px 0 6px}
.od-sync textarea{width:100%;font:12px/1.4 var(--mono);color:var(--ink);background:transparent;border:1px solid var(--line);padding:8px;resize:vertical;word-break:break-all}
.od-sync button[data-copy],.od-sync button[data-apply],.od-sync button[data-fapply],.od-sync button[data-aapply]{margin-top:6px;min-height:38px;padding:0 14px}
.od-sync .au{display:flex;gap:8px;font-size:13px;margin:8px 0}.od-sync .au>i{flex:none;width:8px;height:8px;border-radius:50%;margin-top:6px}.od-sync .au>span{flex:1;min-width:0}.od-sync a{color:inherit;text-underline-offset:3px}
.od-sync form{display:flex;flex-wrap:wrap;gap:6px 10px;align-items:center;margin-top:6px}.od-sync form input{flex:1 1 150px;min-width:0;min-height:38px;padding:0 10px}.od-sync form button{min-height:38px;padding:0 14px}
.od-sync select{width:100%;min-height:40px;margin-top:8px;font:inherit}
.od-sync .bt{display:flex;flex-wrap:wrap;gap:8px}.od-sync .bt button,.od-sync .fb{min-height:38px;padding:0 14px}
.od-sync .fb{display:inline-flex;align-items:center;border:1px solid var(--line);cursor:pointer;font-size:14px}.od-sync .fb:focus-within{outline:2px solid var(--ink);outline-offset:2px}.od-sync .fb input{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.od-hist{position:fixed;z-index:65;top:56px;right:12px;width:min(360px,calc(100vw - 24px));max-height:min(520px,75vh);overflow:auto;background:var(--bg);border:1px solid var(--ink);box-shadow:0 10px 30px rgba(0,0,0,.25);font-family:var(--sans);font-size:13px}
.od-hist header{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--bg)}
.od-hist header b{font-size:15px}.od-hist header button{background:transparent;color:var(--mute);border:0;font:inherit;font-size:12px;cursor:pointer;min-height:32px}
.od-hist a{display:block;padding:9px 12px;border-bottom:1px solid var(--line);color:var(--ink);text-decoration:none;border-left:3px solid var(--line)}
.od-hist a.B{border-left-color:var(--up)}.od-hist a.S{border-left-color:var(--dn)}.od-hist a.new{background:color-mix(in srgb,var(--ink) 6%,transparent)}
.od-hist header a{display:inline;padding:0;border:0}.od-hist a:hover{background:color-mix(in srgb,var(--ink) 9%,transparent)}
.od-hist small{float:right;color:var(--mute);font-family:var(--mono);font-size:12px}.od-hist p{margin:2px 0 0;color:var(--mute)}
.od-hist .empty{padding:18px 12px;color:var(--mute)}
.od-hist .nt{margin:0;padding:9px 12px;border-bottom:1px solid var(--line)}.od-hist .nt button{min-height:32px;padding:0 10px;margin-right:6px;font-size:13px}
.odl{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:14px;margin:6px 0 0;font-family:var(--sans);align-items:center}
.odl span{color:var(--mute)}.odl a{color:var(--ink);text-underline-offset:3px}
.odl button{background:transparent;border:1px solid var(--line);color:var(--ink);min-height:32px;padding:0 10px;font:inherit;font-size:13px;cursor:pointer}
.odl button[aria-pressed=true]{color:var(--act);border-color:var(--act)}`;
function shellStyle(){if(document.getElementById('od-shcss'))return;const st=document.createElement('style');st.id='od-shcss';st.textContent=shcss;document.head.appendChild(st)}
/* 브라우저 알림 상태: 마우스가 있는 기기에서만 물어봐요 */
const noteState=()=>'Notification'in window&&matchMedia('(hover:hover)').matches?Notification.permission:'';
function openHist(){shellStyle();let p=document.querySelector('.od-hist');if(p){p.remove();return}
  const seen=LS.get('od-alerts-seen',0),h=LS.get('od-alerts',[]);p=document.createElement('div');p.className='od-hist';p.setAttribute('role','dialog');p.setAttribute('aria-label','알림 기록');
  const tm=t=>{const d=new Date(t);return`${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`};
  const pn=noteState();
  p.innerHTML=`<header><b>알림 기록</b><span><a href="./alert.html" style="font-size:12px;color:var(--ink);margin-right:10px">📱 폰 알림 설정</a><button type="button" data-sync style="margin-right:8px">⇄ 옮기기 · 백업</button><button type="button" data-clear>모두 지우기</button></span></header>`+(pn==='default'?'<p class="nt"><button type="button" data-nt>브라우저 알림 켜기</button>다른 창을 보고 있어도 새 상장, 알림선, 제한 시간을 알려 줘요. 이 사이트는 열려 있어야 해요.</p>':pn==='denied'?'<p class="nt">브라우저 알림이 막혀 있어요. 주소창 왼쪽 아이콘에서 알림을 허용하면, 다른 창을 보고 있어도 새 상장과 알림선을 알려 줘요.</p>':'')+(h.length?h.map(a=>`<a href="${esc(a.href||'#')}" class="${esc(a.side)} ${a.t>seen?'new':''}"><small>${tm(a.t)}${a.from?' · '+esc(a.from):''}</small><b>${esc(a.title)}</b>${a.body?`<p>${esc(a.body)}</p>`:''}</a>`).join(''):'<div class="empty">아직 알림이 없어요. 새 상장, 알림선, 제한 시간은 이 사이트의 어느 페이지든 열려 있으면 알려 주고, 청산·김프·호가 감시·급등 준비는 그 페이지가 열려 있을 때 알려 줘요.</div>');
  document.body.appendChild(p);LS.set('od-alerts-seen',Date.now());bellBadge();
  p.querySelector('[data-sync]').onclick=()=>{p.remove();openSync()};
  {const b=p.querySelector('[data-nt]');if(b)b.onclick=()=>Notification.requestPermission().catch(()=>'').then(r=>{p.remove();openHist();if(r==='granted')toast('브라우저 알림을 켰어요','다른 창을 보고 있을 때도 알려 드릴게요')})}
  p.querySelector('[data-clear]').onclick=()=>{LS.set('od-alerts',[]);p.remove();bellBadge()};
  setTimeout(()=>document.addEventListener('pointerdown',function off(e){if(!p.contains(e.target)&&!e.target.closest('#od-bell')){p.remove();document.removeEventListener('pointerdown',off)}}));
}
/* ---- 테마 ---- */
const THEMES=[['','◐','기기 설정 따르기'],['dark','☾','다크'],['light','☀','라이트']];
function setTheme(t){if(t)document.documentElement.dataset.theme=t;else delete document.documentElement.dataset.theme;try{t?localStorage.setItem('od-theme',t):localStorage.removeItem('od-theme')}catch(e){}window.dispatchEvent(new Event('od-theme'))}
/* ---- 관심 코인 ---- */
const favs=()=>LS.get('od-fav',[]);
const isFav=b=>favs().includes(b);
function toggleFav(b){let f=favs();f=f.includes(b)?f.filter(x=>x!==b):[b,...f];LS.set('od-fav',f.slice(0,40));window.dispatchEvent(new Event('od-fav'));return f.includes(b)}
/* ---- 내 차트 사이트(같은 주소의 첫 화면)에서 그 코인 열기: 바이낸스 선물에 있는 코인만. 이름 붙은 탭(od-chart) 하나를 계속 다시 써요 ---- */
const CHARTSITE='https://wuho94551-cloud.github.io/',CHARTTIP='내 차트 사이트에서 이 코인을 열어요. 여러 번 눌러도 같은 탭에 열려요';
const chartUrl=s=>/^[A-Z0-9]{2,24}$/.test(s)?`${CHARTSITE}?s=${s}&m=futures`:'';
const chartFor=async base=>chartUrl(await binFind(base)||'');
/* ---- 같은 코인 바로가기 ---- */
function coinLinks(host,base,here){shellStyle();navCoin(base);const b=encodeURIComponent(base);
  const L=[['view','한눈에',`./view.html#${b}`],['coin','코인 분석',`./coin.html#${b}`],['watch','호가 감시',`./watch.html#${b}`],['cvd','CVD',`./cvd.html#${b}`],['plan','진입 전 점검',`./plan.html#${b}`],['wd','거래소 출금 점검',`./coin.html#${b}!wd`]].filter(x=>x[0]!==here);
  host.innerHTML=`<button type="button" data-fav aria-pressed="${isFav(base)}" title="관심 코인">${isFav(base)?'★':'☆'} 관심</button><span class="od-dup">이 코인으로</span>`+L.map(x=>`<a href="${x[2]}"${x[0]==='wd'?'':' class="od-dup"'}>${x[1]} →</a>`).join('')+(here!=='chart'?`<a href="#" data-chart>차트 창 →</a>`:'')+`<a data-cs target="od-chart" title="${CHARTTIP}" hidden>차트 사이트 →</a>`;
  {const a=host.querySelector('[data-cs]');chartFor(base).then(u=>{if(u){a.href=u;a.hidden=false}}).catch(()=>{})}
  host.querySelector('[data-fav]').onclick=e=>{const on=toggleFav(base);e.currentTarget.setAttribute('aria-pressed',on);e.currentTarget.textContent=(on?'★':'☆')+' 관심'};
  const ch=host.querySelector('[data-chart]');if(ch)ch.onclick=e=>{e.preventDefault();openChart(base)};
  host.classList.add('odl')}
/* ---- 메뉴 도구 (🔔, 테마) ---- */
/* ---- 연결 상태 확인: 사이트를 열 때(10분에 한 번) 거래소마다 가장 가벼운 요청 하나로 확인. 결과는 이 기기 탭끼리 공유 ---- */
const NETS=[['binF','바이낸스 선물','https://fapi.binance.com/fapi/v1/time','오늘의 후보, 한눈에, 차트. 안 되면 차트는 그동안 Bybit로 보여주고 후보는 지난 결과를 둬요'],
  ['binS','바이낸스 현물','https://api.binance.com/api/v3/time','현물 순매수, CVD, 김프 기준 가격'],
  ['bybit','Bybit','https://api.bybit.com/v5/market/time','연구, 신호 검증, 대신 쓰는 차트'],
  ['okx','OKX','https://www.okx.com/api/v5/market/ticker?instId=BTC-USDT','청산, 김프 비교'],
  ['gate','Gate','https://api.gateio.ws/api/v4/spot/tickers?currency_pair=BTC_USDT','바이낸스에 없는 코인, 김프 비교'],
  ['upbit','업비트','https://api.upbit.com/v1/ticker?markets=KRW-BTC','김프'],
  ['bithumb','빗썸','https://api.bithumb.com/public/assetsstatus/BTC','김프, 입출금 상태']];
const netGet=()=>{try{return JSON.parse(localStorage.getItem('od-net')||'null')}catch(e){return null}};
let NETBUSY=null;
async function netCheck(force){const L=netGet();if(!force&&L&&Date.now()-L.t<10*60e3)return L;if(NETBUSY)return NETBUSY;
  NETBUSY=(async()=>{const S={},one=async(k,u,h)=>{const bh=binHost(u),bk=()=>bh?binBlock(bh):null;{const b=bk();if(b){S[k]={ok:false,blk:b.until,code:b.code};return}}
      const t0=Date.now(),ac=new AbortController(),tm=setTimeout(()=>ac.abort(),8000);
      try{const r=await fetch(u,{signal:ac.signal,cache:'no-store',headers:h});S[k]={ok:r.ok,code:r.status,ms:Date.now()-t0}}catch(e){const b=bk();S[k]=b?{ok:false,blk:b.until,code:b.code}:{ok:false,code:0,ms:Date.now()-t0,to:e&&e.name==='AbortError'}}finally{clearTimeout(tm)}};
    const up=async()=>{const t0=Date.now();try{const o=await upbitAll(10*60e3);S.upbit={ok:true,code:200,ms:Date.now()-o.t<5e3?Date.now()-t0:0}}catch(e){const c=upbCache();S.upbit=e&&e.code===429?{ok:true,code:429,ms:0,lim:true}:c&&Date.now()-c.t<30*60e3?{ok:true,code:200,ms:0}:{ok:false,code:0,ms:Date.now()-t0}}};
    const J=NETS.filter(n=>n[0]!=='upbit').map(n=>one(n[0],n[2]));J.push(up());const w=workerCfg();if(w)J.push(workerHealth(true).then(h=>{S.worker=h.ok?{ok:true,code:200,ms:h.ms||0,v:h.v}:{ok:false,code:h.code||0,ms:0}}));
    await Promise.all(J);const out={t:Date.now(),S};try{localStorage.setItem('od-net',JSON.stringify(out))}catch(e){}return out})();
  try{return await NETBUSY}finally{NETBUSY=null;netPaint()}}
const netBad=L=>L?Object.entries(L.S).filter(([k,v])=>!v.ok).map(([k])=>k):[];
const netName=k=>k==='worker'?'폰 알림 워커':(NETS.find(n=>n[0]===k)||[])[1]||k;
/* 바이낸스는 마지막 확인보다 지금 막혔는지가 먼저 */
const netLive=()=>{const L=netGet();if(L&&L.S)for(const[k,h]of[['binF',BINF],['binS',BINS]]){const b=binBlock(h),v=L.S[k];if(b)L.S[k]={ok:false,blk:b.until,code:b.code};else if(v&&v.blk)L.S[k]={ok:true,code:200,ms:0}}return L};
function netPaint(){const b=document.getElementById('od-net');if(!b)return;const L=netLive(),bad=netBad(L),c=!L?'var(--mute)':!bad.length?'var(--ok)':bad.includes('binF')||bad.length>=3?'var(--bad)':'var(--act)';
  b.innerHTML=`<i style="display:block;width:10px;height:10px;border-radius:50%;background:${c};margin:0 auto"></i>`;const t=!L?'연결 상태 확인 중':!bad.length?'연결 상태: 모두 정상':'연결 안 됨: '+bad.map(netName).join(', ');b.title=t;b.setAttribute('aria-label',t);
  const p=document.querySelector('.od-netp');if(p)netPanel(p)}
function netPanel(p){const L=netLive(),tm=t=>new Date(t).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});
  /* 이 브라우저(차트 사이트 포함)가 최근 1분에 쓴 양과, 한 시간 안에 거절당했다면 그때 쓴 양 */
  const binUse=h=>{const m=BINLIM[h][0],b=LS.get(binKey(h),null),pc=v=>Math.round(v/m*100)+'%';return`. 최근 1분 동안 이 브라우저가 쓴 양은 한도의 ${pc(binUsed(h))}`+(b&&b.at&&Date.now()-b.at<36e5?`. ${tm(b.at)}에 거절됐고 그때 쓴 양은 ${pc(b.u||0)}`+((b.u||0)<m*.7?'라서, 같은 인터넷의 다른 기기나 프로그램이 한도를 함께 쓴 것 같아요':'예요'):'')};
  const row=(k,nm,use)=>{const v=L&&L.S[k];const st=!v?['확인 중','var(--mute)']:v.lim?['정상 (요청이 많아 잠시 쉬는 중)','var(--ok)']:k==='worker'&&v.ok&&v.v<WORKER_V?[`옛 버전 (v${v.v}) · 폰 알림에서 새 코드로 바꿔 주세요`,'var(--act)']:v.ok?[v.ms>3000?`느림 ${(v.ms/1000).toFixed(1)}초`:v.ms?`정상 ${v.ms}ms`:'정상',v.ms>3000?'var(--act)':'var(--ok)']:v.blk?[`막힘 · ${tm(v.blk)}쯤 풀려요`,'var(--bad)']:[v.to?'응답 없음 (8초)':v.code?`거절 (HTTP ${v.code})`:'연결 실패','var(--bad)'];
    return`<div style="padding:9px 12px;border-bottom:1px solid var(--line)"><div style="display:flex;justify-content:space-between;gap:10px"><b style="font-weight:600">${esc(nm)}</b><span style="color:${st[1]};white-space:nowrap">● ${esc(st[0])}</span></div><div style="font-size:12px;color:var(--mute);margin-top:2px">${esc(use)}</div></div>`};
  p.innerHTML=`<header><b>연결 상태</b><button type="button" data-re>지금 다시 확인</button></header>`+NETS.map(n=>row(n[0],n[1],n[3]+(n[0]==='binF'?binUse(BINF):n[0]==='binS'?binUse(BINS):''))).join('')+(workerCfg()?row('worker','폰 알림 워커','사이트를 꺼도 오는 텔레그램 알림과 신호 기록'):`<div style="padding:9px 12px;border-bottom:1px solid var(--line)"><div style="display:flex;justify-content:space-between;gap:10px"><b style="font-weight:600">폰 알림 워커</b><span style="color:var(--mute);white-space:nowrap">● 이 기기는 연결 안 됨</span></div><div style="font-size:12px;color:var(--mute);margin-top:2px"><a href="./alert.html">폰 알림</a> 3번에서 워커 주소와 SITE_KEY를 넣으면 연결돼요</div></div>`)+
    `<div style="padding:9px 12px;font-size:12px;color:var(--mute)">${L?tm(L.t)+' 확인 · ':''}사이트를 열 때 10분에 한 번 확인해요. 계정이나 로그인과는 상관없는 공개 시세 연결이에요.</div>`;
  p.querySelector('[data-re]').onclick=async e=>{e.currentTarget.disabled=true;e.currentTarget.textContent='확인 중…';await netCheck(true)}}
function openNet(){shellStyle();let p=document.querySelector('.od-netp');if(p){p.remove();return}document.querySelector('.od-hist:not(.od-netp)')?.remove();
  p=document.createElement('div');p.className='od-hist od-netp';p.setAttribute('role','dialog');p.setAttribute('aria-label','연결 상태');document.body.appendChild(p);netPanel(p);
  setTimeout(()=>{const off=e=>{if(!p.isConnected){document.removeEventListener('click',off);return}if(!p.contains(e.target)&&!e.target.closest('#od-net')){p.remove();document.removeEventListener('click',off)}};document.addEventListener('click',off)},0)}
function netBoot(){const before=netBad(netGet()).join();netPaint();phPaint();if(workerCfg())workerHealth().catch(()=>{});netCheck().then(L=>{const bad=netBad(L).filter(k=>!L.S[k].blk);/* 막힌 바이낸스는 노란 띠가 알려요 */if(bad.length&&bad.join()!==before){try{toast('연결 안 됨: '+bad.map(netName).join(', '),'위쪽 점을 누르면 자세히 나와요')}catch(e){}}});
  addEventListener('od-bin-up',()=>netCheck(true).catch(()=>{}));addEventListener('storage',e=>{if(e.key==='od-net'||/^(od-bin-block|lcx:cool:)/.test(e.key||''))netPaint();if(e.key==='od-wh'||e.key==='od-worker')phPaint()})}
function shell(){const t=document.getElementById('od-tools');if(!t||t.dataset.ok)return;t.dataset.ok=1;shellStyle();
  const cur=()=>document.documentElement.dataset.theme||'';
  t.innerHTML=`<button type="button" id="od-find" title="코인 검색 ( / )" aria-label="코인 검색">🔍</button><button type="button" id="od-net"></button><button type="button" id="od-sync" title="설정 옮기기 · 백업" aria-label="설정 옮기기 · 백업">⇄</button><button type="button" id="od-theme" title="화면 테마"></button><button type="button" id="od-bell" title="알림 기록" aria-label="알림 기록">🔔</button>`;
  t.querySelector('#od-find').onclick=()=>openSearch();t.querySelector('#od-sync').onclick=openSync;t.querySelector('#od-net').onclick=openNet;netBoot();bkPaint();
  const tb=t.querySelector('#od-theme'),paint=()=>{const th=THEMES.find(x=>x[0]===cur())||THEMES[0];tb.textContent=th[1];tb.title='화면 테마: '+th[2]+' (누르면 바뀜)';tb.setAttribute('aria-label',tb.title)};paint();
  tb.onclick=()=>{const i=THEMES.findIndex(x=>x[0]===cur());setTheme(THEMES[(i+1)%THEMES.length][0]);paint()};
  t.querySelector('#od-bell').onclick=openHist;bellBadge();
  }
/* ---- 코인 아이콘: 코인 분석에서 본 코인은 CoinGecko 이미지를 저장해 쓰고, 없으면 공개 아이콘 모음, 그것도 없으면 글자 배지 ---- */
const ICN=(()=>{try{return JSON.parse(localStorage.getItem('od-icons')||'{}')}catch(e){return{}}})();
function setIcon(sym,url){if(!sym||!url||ICN[sym]===url)return;ICN[sym]=url;try{localStorage.setItem('od-icons',JSON.stringify(ICN))}catch(e){}}
function coinIcon(sym,px=20){sym=String(sym||'').toUpperCase().replace(/^1000+/,'');const t=sym.slice(0,3),s=`width:${px}px;height:${px}px`;
  const badge=`<span class="od-ic od-icb" style="${s};font-size:${Math.round(px*.38)}px">${esc(t)}</span>`;
  const alt=`https://assets.coincap.io/assets/icons/${encodeURIComponent(sym.toLowerCase())}@2x.png`;
  const first=ICN[sym]||alt;
  return `<img class="od-ic" style="${s}" src="${esc(first)}" alt="" loading="lazy" data-alt="${ICN[sym]?esc(alt):''}" data-b="${esc(t)}">`}
/* ---- 설정 옮기기 · 백업 ----
   저절로: 기록은 한 시간에 한 번 깃허브에(sigSync), 설정까지 전부는 여섯 시간에 한 번 내 워커에(bkPush).
   파일: 설정과 기록(후보 기록·매매 일지·실전 기록) 전부. 불러오면 설정은 파일 것으로 바뀌고, 기록·관심 코인·저장 지갑은 지우지 않고 합쳐요.
   코드: 설정만 짧게. 어느 쪽에도 API 키·토큰·워커 주소는 넣지 않고, 다시 받으면 되는 저장본(캐시)도 빼요 */
const SKIP=/^(cg:|k-|uk-|od-alerts?$|od-alerts-seen$|kimp-names$|od-icons$|od-gh-token$|od-gist-id$|od-sig-gist$|od-siglog-sync$|od-siglog-t$|od-fx$|od-worker$|od-circ$|od-tokmap$|od-cand-last$|od-regime$|od-coin$|od-last:|od-bin-block$|od-bin-syms$|od-net$|od-snap:|od-upb$|od-upb-at$|od-wh$|od-liq-ev$|od-unlock-sum$|od-unlock-try$|od-flow$|od-upb-warn$|od-cfg-pushed$|od-xgap$|od-xgap-at$|od-xsame$|od-xflow$|od-xw$|od-pocket$|od-solrpc$|od-cand-fill$|od-cand-fill-at$|od-gapfind-last2$|od-gapseen-|od-gap-h:|od-gap-code$|od-gap-fired$|od-os-h4$|od-os-seen$|od-ul-(?:upk|btk|bnk|upl|at|w)$|od-bu-(?:snap|at)$|od-ln-at$|od-ln-w$|od-ring-seen$|od-study-sum$|od-bk-at$|od-bk-w$|od-rec-st$|od-dev$)/;
const MINE=/^(od-|odc-|scvd-|liq-|kimp-|lm-|sc-|su-|ul-|w-|bt-|jr-|pu-|st-|vw-|coin$|tf$)/;
/* 기록은 파일에만 넣어요 (코드에 넣으면 수십만 글자가 돼요) */
const RECS=/^(od-cand-log|od-cand-xlog|od-cand-cov|od-cand-clr|od-siglog|od-siglog-clr|od-journal|od-os-log|od-ul-log|od-rb-log|od-plan-tm)$/;
function syncKeys(rec){const o={};for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&MINE.test(k)&&!SKIP.test(k)&&(rec||!RECS.test(k)))o[k]=localStorage.getItem(k)}return o}
/* 합치기: 같은 것은 내용이 더 채워진 쪽을 남겨요 */
const mUni=(a,b,key,pick=(x,y)=>Object.keys(y).length>Object.keys(x).length?y:x)=>{const m=new Map();for(const x of [...(a||[]),...(b||[])]){if(x==null)continue;const k=key(x);m.set(k,m.has(k)?pick(m.get(k),x):x)}return[...m.values()]};
const mNew=(x,y)=>(y.u||0)>(x.u||0)?y:x,mTop=(L,n)=>L.sort((x,y)=>(y.t||0)-(x.t||0)).slice(0,n),mRow=x=>x.id||[x.k,x.b||x.s||x.sym,x.t].join('|');
/* 신호 기록: 같은 신호를 두 기기가 따로 적었으면(72시간 안) 이 기기 것을 남기고 빈 칸만 채워요 */
const mSig=(key,near,same)=>(a,b,n=CAP[key])=>{const L=[...a],G=new Map(),of=x=>G.get(x.b)||G.set(x.b,[]).get(x.b);for(const z of L)of(z).push(z);
  for(const x of b){const g=of(x),y=g.find(z=>same(z,x));if(y){for(const c in x)if(y[c]==null)y[c]=x[c]}else if(!near(g,x)){L.push(x);g.push(x)}}return mTop(L,n)};
const MERGE={'od-fav':(a,b)=>[...new Set([...a,...b])],'od-wallets':(a,b)=>mUni(a,b,x=>String(x.addr).toLowerCase()),'od-gap':(a,b)=>mUni(a,b,x=>x.id),'od-lines':(a,b)=>lnMerge(a,b),
  'od-cand-log':mSig('od-cand-log',(L,x)=>!SETUP[x.k]||candNear(L,x.b,x.k,x.t),(z,x)=>z.b===x.b&&z.k===x.k&&z.t===x.t),
  'od-cand-xlog':mSig('od-cand-xlog',(L,x)=>L.some(z=>z.b===x.b&&z.r===x.r&&Math.abs(z.t-x.t)<72*36e5),(z,x)=>z.b===x.b&&z.r===x.r&&z.t===x.t),
  /* 빠짐없이 적힌 기간: 두 기간이 이어지면 합치고, 떨어져 있으면 나중 것 */
  'od-cand-cov':(a,b)=>!(b.t>0)?a:!(a.t>0)?b:a.a<=b.t&&b.a<=a.t?{...a,a:Math.min(a.a,b.a),t:Math.max(a.t,b.t)}:a.t>=b.t?a:b,
  /* 후보 기록을 지운 때 {n 지운 번째, t 이 앞의 기록은 지움}. n이 큰 쪽이 나중 일 */
  'od-cand-clr':(a,b)=>(b.n||0)>(a.n||0)?b:a,
  'od-siglog-clr':(a,b)=>Math.max(+a||0,+b||0),'od-siglog':(a,b)=>slMerge(b,a,+localStorage.getItem('od-siglog-clr')||0),
  'od-journal':(a,b)=>({trades:mUni(a.trades,b.trades,x=>x.id,mNew),memos:mUni(a.memos,b.memos,x=>x.id,mNew)}),
  'od-os-log':(a,b,n=CAP['od-os-log'])=>mTop(mUni(a,b,mRow),n),'od-ul-log':(a,b,n=CAP['od-ul-log'])=>{const G=[...a];for(const e of b)ulMerge(G,e);return mTop(G,n)},
  /* 반등 숏 기록: 결과가 채워진 쪽을 남기고, 처음 본 때는 이른 쪽 */
  'od-rb-log':(a,b,n=CAP['od-rb-log'])=>mTop(mUni(a,b,x=>x.s+'|'+x.t,(x,y)=>{const[w,l]=y.net!=null&&x.net==null?[y,x]:[x,y],f=(y.seen||0)<(x.seen||0)?y:x;return{...l,...w,seen:f.seen,late:f.late}}),n),'od-plan-tm':(a,b)=>mTop(mUni(a,b,mRow),20)};
const syncOk=d=>Object.keys(d||{}).filter(k=>MINE.test(k)&&!SKIP.test(k)&&typeof d[k]==='string');
/* 파일과 코드는 남이 만든 것일 수도 있어요. 글자에 태그 모양이 섞여 있으면 태그로 읽히지 않게 '<' 뒤에 보이지 않는 글자를 넣어 둬요 */
const noTag=s=>{if(/\\u003c/i.test(s))try{s=JSON.stringify(JSON.parse(s))}catch(e){}return s.replace(/<(?=[a-z!?\/])/gi,'<\u200b')};
function syncPut(d){const J=s=>{try{return JSON.parse(s)}catch(e){return null}},K=syncOk(d);
  /* '기록 지우기' 시각을 먼저 맞춰야 지운 실전 기록이 되살아나지 않아요 */
  for(const k of K.sort((x,y)=>/-clr$/.test(y)-/-clr$/.test(x))){const M=MERGE[k],a=M&&J(localStorage.getItem(k)),b=M&&J(d[k]);let v=d[k];if(M&&a!=null&&b!=null)try{v=JSON.stringify(M(a,b))}catch(e){continue}
    localStorage.setItem(k,noTag(v))}
  /* 지운 뒤에 후보 기록을 일부러 다시 불러왔으면 살려 둬요. 그대로 두면 다음에 깃허브와 맞출 때 또 지워져요 */
  if(K.includes('od-cand-log')){const c=LS.get('od-cand-clr',null);if(c&&c.t&&candLog().some(x=>x.t<c.t))LS.set('od-cand-clr',{n:c.n+1,t:0})}
  return K.length}
/* 한 번에 넘기면 스택이 넘쳐서(12만 글자 안팎) 나눠서 바꿔요 */
const b64u8=u=>{let s='';for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode(...u.subarray(i,i+32768));return btoa(s)},u8b64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const zip=async(u,T)=>new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new T('deflate-raw'))).arrayBuffer());
/* OD2: 압축한 코드 · OD1: 압축을 못 하는 브라우저와 예전 코드 */
async function syncCode(o){const u=new TextEncoder().encode(JSON.stringify(o));if(window.CompressionStream)try{return'OD2:'+b64u8(await zip(u,CompressionStream))}catch(e){}return'OD1:'+b64u8(u)}
async function syncRead(s){s=s.replace(/\s+/g,'');const v=s.slice(0,4),u=u8b64(s.slice(4));if(v==='OD2:')return JSON.parse(new TextDecoder().decode(await zip(u,DecompressionStream)));if(v==='OD1:')return JSON.parse(new TextDecoder().decode(u));throw 0}
/* ---- 기록 저절로 저장: 내 워커 ----
   설정, 지갑, 알림선, 매매 일지까지 '파일로 저장'과 같은 내용을 여섯 시간에 한 번(바뀐 것이 있을 때) 폰 알림 워커의 저장소에 넣어요. 내 Cloudflare 계정 안이고 SITE_KEY가 맞아야 열려요.
   기기마다 하루 하나씩 45일, 달마다 하나씩은 계속 남아서 지난 날로 되돌릴 수 있어요. API 키, 토큰, 워커 주소는 여기에도 넣지 않아요 ---- */
const len=v=>Array.isArray(v)?v.length:0,bkJ=(k,d)=>{try{return JSON.parse(d?d[k]:localStorage.getItem(k))}catch(e){return null}},bkRec=d=>['od-cand-log','od-cand-xlog','od-siglog','od-os-log','od-ul-log','od-rb-log'].reduce((s,k)=>s+len(bkJ(k,d)),0);
const bkSum=d=>{const jr=bkJ('od-journal',d),live=a=>(a||[]).filter(x=>!x.del).length,j=jr?live(jr.trades)+live(jr.memos):0;return[`기록 ${bkRec(d).toLocaleString()}건`,j?`매매 일지 ${j}건`:'',`관심 코인 ${len(bkJ('od-fav',d))}개`,`저장 지갑 ${len(bkJ('od-wallets',d))}개`].filter(Boolean).join(' · ')};
const bkWhen=t=>{const d=new Date(t),n=new Date(),day=x=>new Date(x).toDateString(),h=d.toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'});return(day(d)===day(n)?'오늘':day(d)===day(n-864e5)?'어제':`${d.getMonth()+1}월 ${d.getDate()}일`)+' '+h};
const bkName=()=>{const u=navigator.userAgent;return(/iPhone/.test(u)?'아이폰':/iPad/.test(u)?'아이패드':/Android/.test(u)?'안드로이드':/Windows/.test(u)?'윈도우 PC':/Mac/.test(u)?'맥':'PC')+' '+(/Edg/.test(u)?'엣지':/SamsungBrowser/.test(u)?'삼성 인터넷':/Whale/.test(u)?'웨일':/Firefox|FxiOS/.test(u)?'파이어폭스':/Chrome|CriOS/.test(u)?'크롬':'사파리')};
const bkOk=h=>h&&h.ok&&h.keyOk&&h.kv&&h.v>=13;
async function bkPush(now){const w=workerCfg(),p=LS.get('od-bk-w',{});if(!w||!now&&Date.now()-Math.max(p.t||0,(p.at||0)-5*36e5)<6*36e5)return;if(!bkOk(await workerHealth(now)))return;
  const o=syncKeys(true),s=JSON.stringify(o);let h=0;for(let i=0;i<s.length;i++)h=h*31+s.charCodeAt(i)|0;if(!now&&p.h===h&&Date.now()-p.t<7*864e5)return;
  let dev=localStorage.getItem('od-dev');if(!dev)localStorage.setItem('od-dev',dev='d'+Math.random().toString(36).slice(2,10));
  LS.set('od-bk-w',{...p,at:Date.now()});await workerPut('/backup',{dev,name:bkName(),sum:bkSum(o),code:await syncCode(o)});LS.set('od-bk-w',{t:Date.now(),h})}
/* 기록 화면에 붙이는 한 마디 */
const recNote=()=>{const g=LS.get('od-rec-st',{});return g.t?` 깃허브에는 ${bkWhen(g.t)}에 저장했어요.`:''};
/* 저장 공간이 모자랄 때 브라우저가 이 사이트부터 지우지 않게 부탁해 둬요. 파이어폭스는 창을 띄워 물어서 '파일로 저장'을 누를 때만 */
const keepStore=()=>{if(navigator.storage?.persist&&!/Firefox/.test(navigator.userAgent))navigator.storage.persisted().then(p=>p||navigator.storage.persist()).catch(()=>{})};
/* 이 기기의 기록이 다른 곳에도 있는지. 없으면 까닭 한 줄 */
function bkBad(){const g=LS.get('od-rec-st',{}),D=864e5,ago=t=>Date.now()-(t||0),tok=!!localStorage.getItem('od-gh-token');if(ago(g.t)<2*D||ago(LS.get('od-bk-w',{}).t)<8*D)return'';
  if(tok&&g.e)return'깃허브에 기록을 저장하지 못하고 있어요: '+g.e;const n=tok||ago(+localStorage.getItem('od-bk-at'))<30*D?0:bkRec();return n<30?'':`기록 ${n.toLocaleString()}건이 이 브라우저에만 있어요`}
function bkPaint(){const b=document.getElementById('od-sync');if(!b)return;const t=bkBad();let d=b.querySelector('i');if(t&&!d){d=document.createElement('i');d.className='od-phd';d.style.cssText='display:inline-block;width:7px;height:7px;border-radius:50%;margin-left:3px;vertical-align:middle;background:var(--act)';b.append(d)}else if(!t&&d)d.remove();b.title=t||'설정 옮기기 · 백업';b.setAttribute('aria-label',t?'백업 · '+t:b.title);
  dispatchEvent(new Event('od-bk'))}
function openSync(){shellStyle();document.querySelector('.od-sync')?.remove();
  const o=syncKeys(),phone=matchMedia('(hover:none)').matches,at=+localStorage.getItem('od-bk-at')||0;
  const p=document.createElement('div');p.className='od-sync';p.setAttribute('role','dialog');p.setAttribute('aria-label','설정 옮기기 · 백업');
  p.innerHTML=`<div class="box"><header><b>설정 옮기기 · 백업</b><button type="button" data-x aria-label="닫기">✕</button></header>
  <p>이 기기: ${bkSum()} · 설정 ${Object.keys(o).length}개. API 키와 토큰, 워커 주소는 어디에도 넣지 않아요.</p>
  <b class="h">1. 저절로 하는 백업</b><div data-au></div>
  <div class="bt"><button type="button" data-now>지금 저장</button><button type="button" class="ghost" data-past hidden>지난 날로 되돌리기</button></div>
  <select data-list aria-label="되돌릴 백업" hidden></select><p data-amsg role="status"></p><button type="button" data-aapply hidden></button>
  <b class="h">2. 파일로 (설정과 기록 전부)</b><p>따로 보관하거나, 다른 기기에서 불러올 때 써요. 매매 일지와 지갑 주소도 들어 있으니 남에게 보내지 마세요.${at?` 마지막 저장 ${bkWhen(at)}.`:''}</p>
  <div class="bt"><button type="button" data-save>파일로 ${phone&&navigator.canShare?'보내기':'저장'}</button><label class="fb">파일 불러오기<input type="file" accept=".json,application/json" data-file></label></div>
  <p data-fmsg role="status"></p><button type="button" data-fapply hidden></button>
  <b class="h">3. 코드로 (설정만)</b><p>메신저로 보내 폰에서 붙여넣기 좋은 짧은 글자예요. 기록은 들어 있지 않아요.</p>
  <textarea readonly rows="3" data-code>만드는 중…</textarea><button type="button" data-copy>코드 복사</button>
  <textarea rows="2" placeholder="다른 기기에서 복사한 코드를 여기에 붙여넣으세요" aria-label="붙여넣을 코드" data-in style="margin-top:12px"></textarea><button type="button" data-apply>이 기기에 적용</button><p data-msg role="status"></p>
  <p>폰에서는 위쪽 🔔을 누르면 '⇄ 옮기기 · 백업'이 있어요.</p></div>`;
  document.body.appendChild(p);const q=s=>p.querySelector(s);let code='';
  q('[data-x]').onclick=()=>p.remove();p.onclick=e=>{if(e.target===p)p.remove()};
  const done=(n,m)=>{m.textContent=`${n}항목을 적용했어요. 새로고침할게요.`;setTimeout(()=>location.reload(),900)},fail=(e,m)=>{m.textContent=e&&/quota/i.test(e.name+e.message)?'이 브라우저의 저장 공간이 모자라서 다 넣지 못했어요.':'적용하지 못했어요: '+(e&&e.message||'알 수 없는 오류')};
  /* 읽은 백업을 보여 주고, 누르면 합치기 */
  const offer=(d,t,m,b)=>{m.textContent=`${bkWhen(t)}에 저장한 것이에요. ${bkSum(d)}. 설정은 그때 것으로 바뀌고, 기록·관심 코인·저장 지갑은 지금 것에 합쳐져요.`;b.hidden=false;b.textContent='이 기기에 합치기';b.onclick=()=>{try{done(syncPut(d),m)}catch(e){fail(e,m)}}};
  /* 저절로 하는 백업: 깃허브(기록)와 내 워커(전부)의 상태 한 줄씩 */
  const am=q('[data-amsg]'),line=(c,h)=>`<div class="au"><i style="background:${c}"></i><span>${h}</span></div>`,OKC='var(--ok)',WC='var(--act)',NO='var(--mute)';
  const form=`<form data-tk><input type="password" placeholder="깃허브 토큰" aria-label="깃허브 토큰" autocomplete="off"><button type="submit">넣기</button><a href="https://github.com/settings/tokens/new?scopes=gist&description=OnchainDesk" target="_blank" rel="noopener">토큰 만들기</a></form>`;
  const paint=()=>{if(!p.isConnected)return removeEventListener('od-bk',paint);const ti=q('[data-tk] input');if(ti&&(ti.value||ti===document.activeElement))return;const g=LS.get('od-rec-st',{}),w=LS.get('od-bk-w',{}),h=whGet(),W=workerCfg(),n=bkRec().toLocaleString(),tok=!!localStorage.getItem('od-gh-token'),A=`<b>기록 ${n}건</b> (깃허브)`,B='<b>설정·지갑·일지까지 전부</b> (내 워커)',ph=t=>`<a href="./alert.html">${t}</a>`;
    q('[data-au]').innerHTML=(!tok?line(NO,`${A}: 토큰을 넣으면 한 시간에 한 번 내 깃허브의 비밀 gist에 저장해요. 다른 기기에 같은 토큰을 넣으면 하나로 합쳐져요.${form}`):g.e?line(WC,`${A}: 저장하지 못했어요. ${esc(g.e)}.${g.t?` 마지막 저장 ${bkWhen(g.t)}.`:''}${/토큰/.test(g.e)?form:''}`):g.t?line(OKC,`${A}: ${bkWhen(g.t)} 저장. 같은 토큰을 넣은 기기끼리 합쳐져요.`):line(NO,`${A}: 곧 처음으로 저장해요.`))+
      (!W?line(NO,`${B}: ${ph('폰 알림')}에서 워커를 연결하면 저절로 저장해요.`):bkOk(h)?line(w.t?OKC:NO,`${B}: ${w.t?bkWhen(w.t)+' 저장. 45일 안의 날로 되돌릴 수 있어요.':'곧 처음으로 저장해요.'}`):line(WC,`${B}: ${!h||!h.ok?'워커에 연결이 안 돼요.':!h.keyOk?'SITE_KEY가 맞지 않아요.':h.v<13?`워커를 새 코드로 바꾸면 저장해요 (지금 v${esc(h.v)}).`:'워커에 저장소(STATE)가 없어요.'} ${ph('폰 알림에서 고치기')}`));
    q('[data-past]').hidden=!W||!bkOk(h);q('[data-now]').hidden=!tok&&!(W&&bkOk(h));
    const f=q('[data-tk]');if(f)f.onsubmit=async e=>{e.preventDefault();const v=f.querySelector('input').value.trim();if(!v)return;localStorage.setItem('od-gh-token',v);const i=f.querySelector('input');i.value='';i.blur();paint();q('[data-now]').click()}};
  addEventListener('od-bk',paint);paint();
  q('[data-now]').onclick=async()=>{const b=q('[data-now]');b.disabled=true;am.textContent='저장하는 중…';const R=await Promise.allSettled([sigSync(),bkPush(true)]),e=R.find(x=>x.status==='rejected');bkPaint();b.disabled=false;am.textContent=e?'저장하지 못한 것이 있어요. 위 줄에서 까닭을 볼 수 있어요.':'저장했어요.';if(R[1].status==='rejected')am.textContent='내 워커에 저장하지 못했어요: '+R[1].reason.message};
  const wget=async k=>{const w=workerCfg(),r=await tfetch(w.url.replace(/\/+$/,'')+'/backup'+(k?'?k='+encodeURIComponent(k):''),{headers:{'x-key':w.key}},20000);if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||'HTTP '+r.status);return k?r.text():r.json()};
  q('[data-past]').onclick=async()=>{const b=q('[data-past]'),s=q('[data-list]');b.disabled=true;am.textContent='백업 목록을 받는 중…';
    try{const S=new Set(),L=(await wget()).list.filter(x=>!S.has(x.n+x.t)&&S.add(x.n+x.t));if(!L.length){am.textContent='아직 저장한 백업이 없어요.';return}
      s.innerHTML='<option value="">되돌릴 날을 고르세요</option>'+L.map(x=>`<option value="${esc(x.k)}" data-t="${+x.t}">${esc(`${bkWhen(+x.t)} · ${x.n} · ${x.s}`)}</option>`).join('');s.hidden=false;am.textContent='';s.focus()}
    catch(e){am.textContent='백업 목록을 받지 못했어요: '+e.message}finally{b.disabled=false}};
  q('[data-list]').onchange=async e=>{const x=e.target.selectedOptions[0],b=q('[data-aapply]');b.hidden=true;if(!x.value){am.textContent='';return}am.textContent='백업을 받는 중…';
    try{const d=await syncRead(await wget(x.value));if(!syncOk(d).length)throw new Error('빈 백업이에요');offer(d,+x.dataset.t,am,b)}catch(er){am.textContent='백업을 받지 못했어요: '+(er&&er.message||'읽을 수 없어요')}};
  syncCode(o).then(c=>{code=c;q('[data-code]').value=c});
  q('[data-copy]').onclick=async()=>{try{await navigator.clipboard.writeText(code);toast('코드를 복사했어요','다른 기기에서 ⇄를 눌러 붙여넣으세요')}catch(e){q('[data-code]').select();toast('복사가 막혀 있어요','선택된 글자를 직접 복사해 주세요')}};
  q('[data-save]').onclick=async()=>{const now=new Date(),z=n=>String(n).padStart(2,'0'),nm=`onchain-desk-${now.getFullYear()}${z(now.getMonth()+1)}${z(now.getDate())}-${z(now.getHours())}${z(now.getMinutes())}.json`,f=new File([JSON.stringify({app:'OnchainDesk',v:1,at:+now,keys:syncKeys(true)})],nm,{type:'application/json'});
    try{if(phone&&navigator.canShare&&navigator.canShare({files:[f]}))await navigator.share({files:[f]});else{const a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=nm;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60e3)}}
    catch(e){if(e.name!=='AbortError')q('[data-fmsg]').textContent='파일을 만들지 못했어요: '+e.message;return}
    localStorage.setItem('od-bk-at',String(+now));bkPaint();let keep=false;try{keep=await navigator.storage?.persist?.()}catch(e){}q('[data-fmsg]').textContent=`${nm} 파일로 저장했어요.${keep?' 이 기기 기록을 브라우저가 마음대로 지우지 않게도 해 뒀어요.':''}`};
  q('[data-file]').onchange=async e=>{const f=e.target.files[0],m=q('[data-fmsg]'),b=q('[data-fapply]');e.target.value='';b.hidden=true;if(!f)return;
    try{const d=JSON.parse(await f.text());if(d.app!=='OnchainDesk'||!syncOk(d.keys).length)throw 0;offer(d.keys,+d.at,m,b)}
    catch(x){m.textContent='이 사이트에서 저장한 파일이 아니에요. onchain-desk로 시작하는 .json 파일을 골라 주세요.'}};
  q('[data-apply]').onclick=async()=>{const m=q('[data-msg]'),b=q('[data-apply]');let d;try{d=await syncRead(q('[data-in]').value);if(!syncOk(d).length)throw 0}catch(e){m.textContent='코드가 올바르지 않아요. OD1: 이나 OD2: 로 시작하는 코드 전체를 붙여넣어 주세요.';return}
    if(!b.dataset.sure){b.dataset.sure=1;b.textContent=`한 번 더 누르면 적용 (${syncOk(d).length}항목)`;m.textContent='이 기기의 설정이 붙여넣은 내용으로 바뀌어요. 관심 코인과 저장 지갑은 합쳐져요.';return}
    try{done(syncPut(d),m)}catch(e){fail(e,m)}}}
/* ---- 공통 메뉴: 4묶음 + 지금 묶음의 페이지 줄. 모든 페이지가 같은 메뉴를 쓰도록 여기서 그림 ---- */
/* 한 줄은 [주소, 이름, 탭]. 탭이 있으면 겹치는 화면을 메뉴 하나로 묶은 것: 메뉴는 첫 탭을 열고, 화면 위쪽 탭 줄로 오가요 */
const NAV=[['매매 신호',[['./cand.html','오늘의 후보'],['./os.html','과매도 반등'],['./listing.html','상장 되돌림'],['./burst.html','급등 되돌림'],['./surge.html','반등 숏·후보'],['./plan.html','진입 전 점검']]],
  ['코인',[['./fav.html','★ 관심',[['./fav.html','표'],['./monitor.html','모니터']]],['./view.html','코인 분석',[['./view.html','한눈에'],['./coin.html','자세히']]],['./watch.html','호가·체결',[['./watch.html','호가 감시'],['./cvd.html','금액별 CVD']]]]],
  ['시장',[['./','홈'],['./kimp.html','김프'],['./liq.html','청산',[['./liq.html','실시간 청산'],['./liqmap.html','청산 압력']]],['./gap.html','체인 갭',[['./gap.html','갭 보기'],['./gapfind.html','갭 찾기']]]]],
  ['온체인',[['./flow.html','입금 폭증'],['./unlock.html','언락'],['./wallet.html','지갑']]],
  ['기록·연구',[['./journal.html','매매 일지'],['./bt.html','신호 검증'],['./study.html','작업 신호 연구'],['./changes.html','업데이트 내역']]]];
const inNav=(p,h)=>p[0]===h||!!p[2]&&p[2].some(t=>t[0]===h);
const pageName=h=>{for(const g of NAV)for(const p of g[1]){if(p[2]){const t=p[2].find(t=>t[0]===h);if(t)return t[1]}else if(p[0]===h)return p[1]}return''};
/* ---- 페이지마다 데이터 출처: 맨 아래 접이식 상자 ---- */
const SRC_L={
  bybit:['Bybit 공개 시장 API','https://bybit-exchange.github.io/docs/v5/intro'],
  binF:['바이낸스 USDⓈ-M 선물 공개 API','https://developers.binance.com/docs/derivatives/usds-margined-futures/general-info'],
  binS:['바이낸스 현물 공개 API','https://developers.binance.com/docs/binance-spot-api-docs'],
  binV:['바이낸스 공개 데이터 저장소','https://data.binance.vision'],
  mexc:['MEXC 선물 공개 API','https://mexcdevelop.github.io/apidocs/contract_v1_en/'],
  gate:['Gate.io 공개 API','https://www.gate.io/docs/developers/apiv4/'],
  okx:['OKX 공개 API','https://www.okx.com/docs-v5/en/'],
  upbit:['업비트 공개 API','https://docs.upbit.com'],
  bithumb:['빗썸 공개 API','https://apidocs.bithumb.com'],
  fx:['ExchangeRate-API (open.er-api.com)','https://www.exchangerate-api.com/docs/free'],
  cg:['CoinGecko API','https://docs.coingecko.com'],
  llama:['DefiLlama 언락 데이터','https://defillama.com/unlocks'],
  ethp:['Ethplorer API','https://github.com/EverexIO/Ethplorer/wiki/Ethplorer-API'],
  rpc:['PublicNode 공개 RPC','https://www.publicnode.com'],
  pokt:['Pocket Network 공개 RPC','https://docs.pocket.network/foundation/api-portal/'],
  alch:['Alchemy 공개 RPC','https://www.alchemy.com/rpc/bnb'],
  dune:['Dune API (내 키)','https://docs.dune.com/api-reference'],
  aws:['AWS 공개 블록체인 데이터','https://registry.opendata.aws/aws-public-blockchain/'],
  bs:['Blockscout API','https://docs.blockscout.com'],
  gh:['GitHub Gist API (내 토큰)','https://docs.github.com/rest/gists'],
  tg:['Telegram Bot API','https://core.telegram.org/bots/api'],
  cf:['Cloudflare Workers (내 워커)','https://developers.cloudflare.com/workers/'],
  coincap:['CoinCap 아이콘','https://coincap.io'],
  lwc:['TradingView Lightweight Charts','https://github.com/tradingview/lightweight-charts'],
  ds:['DexScreener API','https://docs.dexscreener.com/api/reference'],
  gt:['GeckoTerminal API','https://www.geckoterminal.com/dex-api'],
  ston:['STON.fi API','https://docs.ston.fi'],
  sym:['Symbiosis (호스트 체인 공개 RPC, SDK 설정)','https://docs.symbiosis.finance'],
  tonapi:['tonapi.io','https://docs.tonapi.io']};
const GATE_FB='바이낸스 선물에 없는 코인만 Gate.io 선물 contract_stats·candlesticks로 대신';
const UNL_SRC='큰 언락 표시용 일정(emissionsIndex, PC에서 하루 한 번)';
const FI_SRC='펀딩 정산 주기(fundingInfo)';
const SRC_P={
  './':[['binF','오늘의 후보 요약과 관심 코인 판독: 24시간 시세, 1시간 봉 시장가 매수량, 미결제약정, 펀딩비, '+FI_SRC+', 롱숏 비율, 사이트를 안 연 동안의 후보 찾기용 8시간·1시간 봉(PC만)'],['binS','현물 1시간 봉 시장가 매수량'],['','거래소 갭: 바이낸스·OKX·Bybit·게이트·비트겟(폰은 빼고)·업비트·빗썸 현물 시세와 일 봉 200일(같은 코인인지, 며칠째 벌어졌는지)'],['llama',UNL_SRC]],
  './kimp.html':[['upbit','원화 시세·마켓 목록·입출금 상태'],['bithumb','원화 시세·입출금 상태'],['binS','해외 기준가(현물 ticker/price, 기본)'],['bybit','해외 기준가(선택 시)'],['okx','해외 기준가(선택 시)'],['gate','해외 기준가(선택 시), 입출금 상태(spot/currencies, 바이낸스는 개인 키 없이 입출금 상태를 안 줌)'],['cg','달러/원 환율(10분마다)']],
  './bt.html':[['bybit','180일 1시간 봉(kline), 미결제약정(open-interest), 펀딩비 기록(funding/history), 롱숏 계정 비율(account-ratio), 실전 기록의 1·3·7일 뒤 가격(kline)'],['binF','180일 CVD·청산 추정용 1시간 봉 시장가 매수량(klines)'],['gate','바이낸스 선물에 없는 코인만 contract_stats·candlesticks (최근 180일까지만 제공)']],
  './fav.html':[['bybit','가격·펀딩비(tickers), 미결제약정(open-interest)'],['binS','현물 1시간 봉 시장가 매수량으로 CVD(data-api.binance.vision klines)'],['binF','현물이 없으면 선물 1시간 봉으로 CVD'],['upbit','원화 시세(김프)'],['bithumb','입출금 상태'],['gate','입출금 상태(spot/currencies)'],['cg','달러/원 환율(10분마다)'],['llama',UNL_SRC]],
  './view.html':[['bybit','가격·차트(tickers, kline), 미결제약정(open-interest), 펀딩비 기록(funding/history), 롱숏 계정 비율(account-ratio)'],['binF','CVD·청산 추정용 1시간 봉(klines), 평단 나눠 보기(futures/data 상위 트레이더·전체 계정 비율·미결제약정 기록·시장가 매수/매도 비율, aggTrades 최근 2일 체결), 자동 판독의 '+FI_SRC],['binS','현물 체결 크기별 평단(api/v3/aggTrades 최근 7일 체결)'],['gate',GATE_FB],['llama',UNL_SRC]],
  './coin.html':[['cg','코인 검색·정보·컨트랙트 주소'],['binF','CVD(klines의 시장가 매수량), 상위 트레이더 롱/숏(futures/data)'],['bybit','미결제약정·펀딩비'],['okx','최근 약 24시간 청산 합계(liquidation-orders)'],['gate','바이낸스에 없는 코인의 CVD'],['llama','언락 일정·물량'],['bs','주요 보유자, 상위 지갑 분산 흔적, 거래소 유입·유출의 큰 이동: 보유자·토큰 이동·주소 이름표(이더리움·Base·Arbitrum·Optimism·Polygon)'],['ethp','상위 지갑 분산 흔적의 이더리움 토큰 이동, Blockscout가 안 될 때의 주요 보유자'],['rpc','거래소 유입·유출과 출금 점검: 토큰 이동 원본 기록·지갑 거래 수·잔고(이더리움·BSC·Base·Arbitrum·Optimism·Polygon·Avalanche. 솔라나는 유입·유출만. Arbitrum·Optimism은 체인 공식 RPC)'],['pokt','이더리움·BSC에서 PublicNode가 안 주는 오래된 구간의 토큰 이동'],['alch','거래소 유입·유출: 먼저 보여 주는 BSC 순유입(거래소 지갑의 지난 잔고)'],['aws','이더리움·Base 코인의 거래소 유입·유출 30일과 1년: 깃허브가 하루에 두 번 계산해 둔 파일'],['dune','그 밖의 코인의 거래소 유입·유출 30일(내 Dune 키를 넣었을 때)'],['','거래소 지갑: 탐색기(Etherscan 등)에 이름이 공개된 지갑과, 입금 주소를 따라가 찾은 지갑. 거래소 66곳의 1,510개, 솔라나는 60곳의 509개. 마켓 메이커와 수탁 지갑의 이름도 같은 곳에 있어요(cexw.js)'],['','주소 정보 링크: Arkham, Etherscan']],
  './flow.html':[['aws','이더리움 토큰 이동 기록(하루치 파일). 깃허브가 하루에 두 번 받아서 계산(tools/flow.py)'],['binV','걸린 날과 그 뒤 사흘의 1시간 봉'],['cg','계산할 코인의 토큰 주소와 유통량(일주일에 한 번)'],['binF','떠 있는 코인의 그 뒤 가격(1시간 봉 klines)'],['','거래소 지갑 목록은 cexw.js, 계산해 둔 파일은 이 저장소의 data 가지']],
  './watch.html':[['binF','실시간 호가(depth 1000단계 + 변경 스트림)·선물 체결(aggTrade), 15분 봉'],['binS','현물 체결(aggTrade)'],['bybit','바이낸스 선물에 없는 코인만: 호가·체결·봉, 종목 확인(tickers)']],
  './cvd.html':[['binF','선물 실시간 체결(웹소켓 fstream.binance.com/market), 최근 체결(fapi/v1)'],['binS','현물 실시간 체결(웹소켓 stream.binance.com), 최근 체결(data-api.binance.vision)'],['binV','지난 체결 기록 파일(data.binance.vision)']],
  './liq.html':[['binF','실시간 청산(웹소켓 fstream.binance.com/market !forceOrder@arr, 종목마다 1초에 1건까지만 옴)'],['bybit','실시간 청산(웹소켓 stream.bybit.com), 종목 목록(tickers)'],['okx','실시간 청산(웹소켓 ws.okx.com), 계약 정보(instruments)'],['gate','실시간 청산(웹소켓 fx-ws.gateio.ws), 계약 배수(contracts)']],
  './liqmap.html':[['bybit','종목·가격·펀딩비(tickers), 미결제약정(open-interest), 롱숏 계정 비율(account-ratio)'],['binF','청산 구간 추정용 1시간 봉(klines), 미결제약정 기록(Bybit와 합산)'],['okx','실제 청산 금액(점화 경보, liquidation-orders 최근 약 24시간)'],['gate',GATE_FB]],
  './unlock.html':[['llama','언락 일정·물량·유통량(emissionsIndex)'],['cg','유통량(coins/markets, 하루 한 번)'],['bybit','선물이 있는 코인과 가격(tickers)'],['binF','같은 코인인지 맞춰 볼 선물 가격(ticker/price)']],
  './wallet.html':[['bs','체인별 지갑 잔고·거래 내역(각 체인 blockscout.com)'],['rpc','토큰 잔고 흐름: 토큰 정보·잔고, BSC·Avalanche의 토큰 이동'],['pokt','토큰 잔고 흐름: BSC의 오래된 구간'],['binS','토큰 잔고 흐름의 가격(klines). 없으면 바이낸스 선물, Bybit 순서']],
  './cand.html':[['binF','24시간 시세(ticker/24hr), 1시간 봉 시장가 매수량(klines), 펀딩비(premiumIndex, 지난 정산은 fundingRate), '+FI_SRC+', 미결제약정(openInterest), 결과 채우기와 사이트를 안 연 동안의 후보 찾기용 8시간·1시간 봉, 과열 코인의 롱숏 비율(futures/data)'],['binS','현물 1시간 봉 시장가 매수량(klines)'],['bybit','과열 코인의 계정 롱 비중(account-ratio)'],['bithumb','과열 코인의 원화 가격(ticker, 지난 것은 1시간 봉)'],['cg','유통량(coins/markets, 하루 한 번), 토큰 주소(coins/list, 일주일에 한 번)'],['rpc','거래소 순유입: 토큰 이동 원본 기록(솔라나는 하루치)'],['alch','거래소 순유입: BSC 거래소 지갑의 하루 전 잔고'],['pokt','거래소 순유입: 이더리움의 오래된 구간, Alchemy가 안 될 때의 BSC'],['llama',UNL_SRC]],
  './study.html':[['bybit','종목 목록(instruments-info), 1시간 봉(kline), 4시간 미결제약정(open-interest)'],['binF','CVD(1시간 봉 시장가 매수량, 바이낸스 선물에 있는 종목만)']],
  './gap.html':[['ds','DEX 가격·유동성(tokens), 안 되면 GeckoTerminal'],['gt','지난 기록 다시 보기용 1시간·15분 봉(ohlcv)'],['ston','TON 슬리피지 견적(swap/simulate), 토큰 소수 자릿수(assets)'],['rpc','BSC 슬리피지 견적(PancakeSwap v3 QuoterV2), 지갑 토큰 이동(eth_getLogs)'],['sym','브릿지 교환비·coverage·교환·유동성 기록(Octopool 직접 조회), 풀 목록(symbiosis-js-sdk 설정, jsDelivr)'],['gate','현물 가격(tickers), 체인별 입출금(currencies)'],['bithumb','원화 가격, 체인별 입출금(assetsstatus/multichain)'],['binS','현물 호가(bookTicker)'],['okx','현물 가격'],['upbit','원화 가격'],['fx','원화 환율'],['binF','선물 마크·인덱스·펀딩비(premiumIndex, fundingInfo), 미결제약정, 인덱스 구성(constituents)'],['bybit','현물·선물 가격과 펀딩비(tickers), 펀딩 주기·상하한(instruments-info), 인덱스 구성(index-price-components)'],['cf','쿠코인 체인별 입출금·호가(폰 알림 워커가 대신 읽음)'],['tonapi','TON 지갑 기록(jettons/{토큰}/accounts/{주소}/history)'],['lwc','차트']],
  './gapfind.html':[['gate','코인별 체인 목록·컨트랙트 주소·체인별 입출금(currencies)'],['cf','쿠코인 코인별 체인 목록·입출금(폰 알림 워커가 대신 읽음)'],['binF','선물 종목 목록(ticker/price)'],['bybit','선물 종목 목록(tickers)'],['ds','체인별 DEX 가격·유동성(tokens)'],['sym','브릿지 풀 목록(symbiosis-js-sdk 설정, jsDelivr)'],['','거래소끼리: 바이낸스·OKX·Bybit·게이트·비트겟·업비트·빗썸 현물 시세와 일 봉 200일(같은 코인인지, 며칠째 벌어졌는지)']],
  './monitor.html':[['bybit','가격·24시간 변동·펀딩비·거래대금(tickers), 미결제약정(open-interest)'],['binF','CVD(1시간 봉 시장가 매수량)'],['okx','최근 60분 청산(liquidation-orders)']],
  './changes.html':[['','사이트 변경 기록(직접 작성한 changes.json)']],
  './os.html':[['binF','24시간 시세(ticker/24hr), 4시간 봉과 15분 봉(klines), 시장 투매 판단용 비트코인 15분·4시간 봉, 결과 채우기용 봉'],['llama',UNL_SRC],['','검증 수치는 2020-01~2026-11 바이낸스 USDT 무기한 900여 종목(상장폐지 포함)으로 미리 계산한 값']],
  './listing.html':[['upbit','원화 마켓 목록(market/all), 첫 1분 봉(candles)으로 거래 시작 시각, 원화 시세(ticker)'],['bithumb','원화 마켓 목록(market/all), 첫 1분 봉(candles)으로 거래 시작 시각, 원화 시세(ticker)'],['binS','현물 목록과 가격(ticker/price), 첫 1분 봉(klines)'],['binF','선물 가격과 펀딩비(premiumIndex, fundingRate), 종목 종류(exchangeInfo), 5분 봉과 1시간 봉(klines)'],['cf','페이지를 닫아도 잡아 둔 상장 신호 기록(내 워커, Bybit나 MEXC 선물 값)'],['','과거 410건은 세 거래소의 첫 거래 시각과 바이낸스 선물 봉·펀딩비로 미리 계산한 값']],
  './burst.html':[['binF','24시간 시세(ticker/24hr), 1시간 봉과 5분 봉(klines), 펀딩비(premiumIndex, fundingRate), 종목 종류(exchangeInfo), 지금 가격(ticker/price)'],['cf','페이지를 닫아도 잡아 둔 급등 신호 기록(내 워커, Bybit 선물 값)'],['','과거 1,836건은 바이낸스 공개 기록(data.binance.vision)의 1시간·5분 봉과 펀딩비로 미리 계산한 값']],
  './surge.html':[['binF','종목 종류·상장일(exchangeInfo), 24시간 시세(ticker/24hr), 일 봉과 1시간 봉(klines), 펀딩비(premiumIndex, fundingRate), '+FI_SRC],['','점수 규칙과 과거 성적은 바이낸스 공개 기록으로 미리 계산한 값']],
  './plan.html':[['binF','24시간 시세(ticker/24hr), 5분·1시간·일 봉(klines), 펀딩비(premiumIndex), '+FI_SRC],['llama',UNL_SRC],['','손절 배수별 흔들림 비율은 2026년 6~12월 무작위 70종목 5분 봉으로 미리 계산한 값']],
  './journal.html':[['gh','일지 동기화(내 GitHub 토큰, 암호화한 뒤 저장)'],['','매매 기록은 내가 입력한 값']],
  './alert.html':[['tg','텔레그램 알림 보내기'],['cf','사이트를 꺼도 도는 알림 워커(내 Cloudflare 계정)'],['bybit','워커가 보는 가격·펀딩비·지수 가격·미결제약정·계정 비율, 상장 되돌림과 급등 되돌림, 급등락 기록의 봉'],['mexc','워커의 투매 반등 봉과 거래대금 순위, Bybit가 막힌 분의 가격'],['upbit','원화 마켓 목록과 원화 가격'],['bithumb','원화 마켓 목록과 원화 가격'],['bs','지갑 토큰 이동'],['binF','미리보기의 투매 반등(워커는 바이낸스가 막혀서 못 씀)']]};
const SRC_ALL=[['bybit','상단 분위기 줄의 BTC 가격·4시간 봉·미결제약정, 종목 분류(instruments-info)'],['upbit','상단 분위기 줄의 BTC 원화 가격(김프)'],['cg','달러/원 환율(10분마다), 코인 아이콘(코인 분석에서 본 코인)'],['fx','CoinGecko에서 못 받을 때 쓰는 달러/원 환율(하루 한 번)'],['aws','입금 폭증 표시: 깃허브가 하루에 두 번 계산해 둔 파일(한 시간에 한 번 받음)'],['','새 상장 확인(PC 10분, 폰 30분마다): 업비트·빗썸 원화 마켓 목록과 바이낸스 현물 시세(ticker/price). 새 코인이 있으면 그 코인의 봉과 선물 시세'],['binF','급등 확인(한 시간마다): 24시간 시세(ticker/24hr), 거래가 터진 코인이 있으면 그 코인의 1시간 봉(klines)'],['coincap','그 밖의 코인 아이콘'],['lwc','차트 그리기']];
function buildSrc(here){if(document.getElementById('od-src'))return;const P=SRC_P[here];if(!P)return;
  const li=([k,t])=>{const s=SRC_L[k];return`<li>${s?`<a href="${s[1]}" target="_blank" rel="noopener">${s[0]}</a>: `:''}${esc(t)}</li>`};
  const f=document.createElement('footer');f.id='od-src';f.className='od-src';
  f.innerHTML=`<details><summary>데이터 출처</summary><ul>${P.map(li).join('')}</ul><p>모든 페이지 공통</p><ul>${SRC_ALL.map(li).join('')}</ul><p>모두 무료 공개 데이터예요. 거래소마다 집계 방식이 달라 값이 조금씩 다를 수 있고, 추정이라고 적힌 값은 이 사이트가 계산한 값이에요.</p></details>`;
  const bb=document.querySelector('.od-bb');if(bb)document.body.insertBefore(f,bb);else document.body.appendChild(f)}
/* ==== 자동 판독 · 연구 조합 ====
   연구 페이지(study.html)에서 성적을 따져 본 조합. bounce 급락+거래량+현물 매도(반등을 노림), hot 급등+거래량(되돌림, 숏은 꼬리 위험).
   화면 색에는 SETUP.tone을 바로 쓰지 말고 setupNow(k)를 써요: 지금 BTC 장세에서 성적이 약한 조합은 회색으로 */
const SETUP={
  bounce:{n:'반등 후보',fam:'L',tone:'up',d:'24시간 −5%↓ + 거래량 평소 3배↑ + 현물 매도 우위'},
  bounceW:{n:'반등 후보 (약함)',fam:'L',tone:'up',d:'24시간 −5%↓ + 거래량 평소 3배↑ (현물 매도 우위는 아님)'},
  hotS:{n:'과열 주의 (현물 주도)',fam:'H',tone:'dn',d:'24시간 +5%↑ + 거래량 평소 5배↑ + 현물이 이끄는 매수'},
  hot:{n:'과열 주의',fam:'H',tone:'dn',d:'24시간 +5%↑ + 거래량 평소 5배↑'}};
/* 조합별 성적: 연구 페이지를 돌리면 이 기기 od-study-sum에 저장돼요. 돌린 적이 없거나 아래보다 오래됐으면 2026-12-07 연구 결과를 써요 (폰과 PC가 같은 숫자를 보게).
   [건수, 맞은 비율, 3일 뒤 중앙값, 거래당(손절 15%), 거래당(손절 30%)] · 차례로 전체, BTC 상승기, 횡보기, 하락기. 거래당은 방향대로 들어갔을 때, 수수료 0.15%를 뺀 값 */
const STUDY0={at:Date.UTC(2026,11,7,10,30),n:507,days:365,sets:Object.fromEntries(Object.entries({
  bounce:[[288,.5104,.0029,-.007,-.0055],[15,.6667,.0185,.0013,-.0027],[181,.5249,.0083,.0006,0],[92,.4565,-.0104,-.0234,-.017]],
  bounceW:[[670,.4687,-.0077,-.0119,-.0027],[82,.4756,-.005,.0047,-.0018],[379,.4828,-.0029,-.0063,.0109],[209,.4402,-.0154,-.0287,-.0277]],
  hotS:[[909,.7184,-.0556,.0049,.0147],[225,.6444,-.0415,.0009,.0127],[541,.7301,-.0544,.0041,.0107],[143,.7902,-.0763,.0138,.0329]],
  hot:[[2320,.6711,-.051,.0028,.0042],[404,.6064,-.0262,-.0141,-.0174],[1353,.6792,-.0508,.0024,.004],[563,.698,-.0704,.016,.0201]]
}).map(([k,v])=>{const [x,u,f,d]=v.map(([n,ok,med,a15,a30])=>({n,ok,med,a15,a30}));return[k,{...x,reg:{u,f,d}}]}))};
const studySum=()=>{try{const s=JSON.parse(localStorage.getItem('od-study-sum')||'null');return s&&s.sets?s:null}catch(e){return null}};
const studyNow=()=>{const s=studySum();return s&&s.at>=STUDY0.at-6e4?s:STUDY0};
const studySet=k=>{const s=studyNow().sets[k];return s&&s.n?s:STUDY0.sets[k]};
const REGNM={u:'상승기',f:'횡보기',d:'하락기'},sPct=v=>(v>=0?'+':'−')+Math.abs(v*100).toFixed(1)+'%';
/* 이 기기에 저장된 지금 BTC 장세 (candScan이 저장, 12시간 안) */
const regimeLast=()=>{try{const r=JSON.parse(localStorage.getItem('od-regime')||'null');return r&&REGNM[r.g]&&Date.now()-r.t<12*36e5?r:null}catch(e){return null}};
/* 지금 보여 줄 색과 한 줄 성적. 지금 BTC 장세의 사례가 20건 이상이면 그 성적, 아니면 전체 기간.
   반등 쪽은 55% 이상 맞고 거래당 플러스여야, 과열 쪽은 55% 이상 맞아야 색을 입혀요. 아니면 weak = 회색, 참고용 */
function setupNow(k){const S=SETUP[k];if(!S)return null;const x=studySet(k),R=regimeLast(),y=R&&x.reg&&x.reg[R.g],on=!!(y&&y.n>=20),u=on?y:x,L=S.fam==='L',dy=studyNow().days;
  const weak=!(u.n>=20&&u.ok>=.55&&(!L||u.a15>0)),base=on?`지금 같은 BTC ${REGNM[R.g]}에는`:dy>=350?'지난 1년':`지난 ${dy}일`;
  return{k,weak,tone:weak?'':S.tone,base,n:u.n,ok:u.ok,med:u.med,a15:u.a15,txt:setupTxt(S.fam,base,u.n,u.ok,u.a15)}}
const setupTxt=(fam,base,n,ok,a15)=>`${base} ${n.toLocaleString('en-US')}건 중 ${Math.round(ok*100)}%${ok<.5?'만':'가'} 3일 뒤 ${fam==='L'?`오름, 거래당 ${sPct(a15)}`:'내림'}`;
/* 신호가 떴을 때 바로 들어가 사흘 들고, 그 전에 손절 폭(S%)에 닿으면 끝낸 거래 하나. 기록의 c15·c30 = [손절에 닿은 봉(0이면 사흘을 채움), 그때까지의 펀딩비(+ 받음, − 냄)].
   {t 뜬 시각, g 수수료 0.15%만 뺀 값, f 펀딩비, v 다 뺀 값, stop}. 펀딩비를 아직 못 넣었으면 null */
const candTrade=(x,S=15)=>{const c=x['c'+S],d=SETUP[x.k]&&SETUP[x.k].fam==='L'?1:-1;if(!c||x.o3==null)return null;const g=(c[0]?-S/100:d*x.o3)-.0015;return{t:x.t,g,f:c[1],v:g+c[1],stop:c[0]}};
/* 과열 주의를 숏으로 쳤다면 거래당 얼마였는지. '72%가 내림'만 보면 쉬워 보이는데, 오르는 쪽이 훨씬 크게 튀고 비용도 들어서 따로 적어요.
   결과가 나온 실전 기록이 30건 넘으면 그것으로, 아니면 1년 시험으로 (2026-12-26: 바이낸스 선물 197개, 같은 조건, 수수료와 펀딩비를 뺌). k를 주면 그 조합만 */
const HOT0={n:1406,15:-.003,30:-.0018};
function hotShort(k){const L=candLog().filter(x=>(k?x.k===k:x.k==='hot'||x.k==='hotS')&&x.c15&&x.c30&&x.o3!=null),n=L.length,on=n>=30,av=S=>on?L.reduce((s,x)=>s+candTrade(x,S).v,0)/n:HOT0[S],a=av(15),b=av(30),src=on?`실전 ${n.toLocaleString('en-US')}건`:`${k==='hotS'?'과열 전체를 본 ':''}1년 시험 ${HOT0.n.toLocaleString('en-US')}건`;
  return{n:on?n:HOT0.n,live:on,a15:a,a30:b,src,txt:`숏으로 들어갔다면 거래당 ${sPct(a)} (${src}, 손절 15%, 비용 뺌)`,
    tip:`신호가 떴을 때 숏으로 들어가 사흘 들고 있고, 그 전에 15% 오르면 손절한 결과예요. 수수료 0.15%와 펀딩비를 뺐어요. 손절을 30%로 넓히면 거래당 ${sPct(b)}예요.${on?` 1년 시험 ${HOT0.n.toLocaleString('en-US')}건에서는 손절 15%가 ${sPct(HOT0[15])}, 30%가 ${sPct(HOT0[30])}였어요.`:''}${a>0?'':' 내린 코인이 더 많아도, 오른 코인이 훨씬 크게 튀어서 그래요'}`}}
function setupSt(k){const S=SETUP[k],x=studySet(k),ok=Math.round(x.ok*100);
  const weak=x.n<30||x.ok<.55?' · ⚠ 최근 연구에서는 성적이 약해요':'';
  /* 지금 BTC 장세에서의 성적을 뒤에 붙임 */
  let rg='';const R=regimeLast(),y=R&&x.reg&&x.reg[R.g];if(y){const nm=REGNM[R.g],r30=(R.r>=0?'+':'−')+Math.abs(R.r*100).toFixed(0)+'%';
    rg=y.n>=20?` · 지금 같은 BTC ${nm}(30일 ${r30})에는 ${y.n}건 중 ${Math.round(y.ok*100)}% 맞음, 거래당 ${sPct(y.a15)}${S.fam==='L'?'':' (손절 15%, 펀딩비를 빼기 전)'}${y.ok<.55&&!weak?' ⚠':''}`:` · 지금 같은 BTC ${nm}(30일 ${r30}) 사례는 ${y.n}건뿐이라 판단하기 어려워요`}
  return (S.fam==='L'?`과거 ${x.n}건 · 3일 뒤 오른 비율 ${ok}% · 거래당 ${sPct(x.a15)} (바로 진입, 손절 15%, 3일 보유)`:`과거 ${x.n}건 · 3일 뒤 내린 비율 ${ok}% · 3일 뒤 중앙값 ${sPct(x.med)} · 숏은 손절 15%면 ${sPct(x.a15)}, 30%면 ${sPct(x.a30)} (펀딩비를 빼기 전. 일부가 몇 배로 튀는 꼬리 위험) · ${(h=>`펀딩비까지 뺀 ${h.src}은 손절 15%면 ${sPct(h.a15)}, 30%면 ${sPct(h.a30)}`)(hotShort(k))}`)+weak+rg+(k==='hotS'?' · 진입 시험(2026-12-03, 1년 747건, 펀딩비 포함): 신호 뒤 고점에서 10% 꺾인 종가에 숏, 손절 15%, 2일 보유면 거래당 +0.9% · 승률 58%. BTC 상승기에는 우위 없음':'')}
/* 지금 BTC 장세: 직전에 닫힌 일봉 기준 30일 수익률 (연구 페이지와 같은 기준) */
/* 지난 장세: 차트 맨 아래 띠. regimeNow와 같은 기준(그날 전에 끝난 일봉까지의 30일 수익률 ±10%)을 날마다 매긴 것. Map(그날 0시 초 → u·f·d), 한 시간 기억 */
let RGH=null,RGT=0;function regimeHist(){if(RGH&&Date.now()-RGT<36e5)return RGH;RGT=Date.now();
  RGH=fjson('https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1d&limit=1000').then(D=>{const M=new Map();for(let i=31;i<D.length;i++){const x=+D[i-1][4]/+D[i-31][4]-1;M.set(D[i][0]/1000,x>=.1?'u':x<=-.1?'d':'f')}return M}).catch(e=>{RGH=null;throw e});return RGH}
async function regimeNow(){try{const c=JSON.parse(localStorage.getItem('od-regime')||'null');if(c&&Date.now()-c.t<36e5)return c}catch(e){}
  try{const r=await fjson('https://fapi.binance.com/fapi/v1/klines?symbol=BTCUSDT&interval=1d&limit=33');const D=r.filter(k=>k[6]<Date.now());if(D.length<31)return null;const x=+D.at(-1)[4]/+D.at(-31)[4]-1,o={t:Date.now(),g:x>=.1?'u':x<=-.1?'d':'f',r:x};localStorage.setItem('od-regime',JSON.stringify(o));return o}catch(e){return null}}
const setupAt=()=>{const ss=studyNow();return`연구 ${new Date(ss.at).toLocaleDateString('ko-KR')} 기준 (${ss.n}종목, ${ss.days}일, 수수료 0.15% 반영)`};
/* ---- 펀딩비 ----
   정산이 코인마다 1·4·8시간으로 달라서 한 번치만 보면 서로 견줄 수 없어요 (−0.5%도 한 시간마다면 하루 −12%). 그래서 하루치를 앞에 보여 주고, 한 번치와 주기는 옆이나 설명에 적어요.
   바이낸스는 8시간이 아닌 코인을 fundingInfo에 적어 두고, 급하면 1시간으로 바꾸기도 해서 10분만 저장해요. Bybit는 시세에 주기가 같이 와요 (fundingIntervalHour).
   r은 한 번치(0.0001 = 0.01%), h는 몇 시간마다인지. 주기를 모르면(null) 하루치를 지어내지 않고 한 번치를 그대로 적어요.
   BIG(하루 1%)부터는 들고 있는 비용이 커서 코인 이름 옆에 표시하고, CROWD(하루 0.15%, 8시간마다 0.05%와 같은 값)부터는 쏠림으로 봐요 ---- */
let FHP=null;
/* 급변 주의: 1시간마다 정산하는데 펀딩비가 −1.5% 이하. 지난 시험(226건)에서 7일 안 20% 하락 57%, 30% 상승 34%라 방향 신호는 아니에요 */
const SWING=(r,h)=>h===1&&r<=-.015,swingTag=(r,h)=>SWING(r,h)?'<span class="tg wn" title="펀딩비가 −1.5% 이하인데 1시간마다 정산해요. 이렇게 바뀐 코인은 7일 안에 20% 넘게 빠진 경우가 57%, 30% 넘게 오른 경우가 34%였어요. 방향이 아니라 크게 흔들린다는 표시예요">급변 주의</span>':'';
const FUND={BIG:.01,CROWD:.0015,swing:SWING,swingTag,
  /* 한 번만 물어봐요: 못 받아도 화면이 기다리지 않게. 여러 곳에서 같이 불러도 요청은 하나 */
  hours:()=>FHP||(FHP=memo('bin-fund-h',10*6e4,async()=>{const r=await tfetch('https://fapi.binance.com/fapi/v1/fundingInfo',{},8e3),m={};if(!r.ok)throw r.status;for(const x of await r.json()){const h=+x.fundingIntervalHours;if(h>0&&h!==8)m[x.symbol]=h}return m}).catch(()=>null).finally(()=>{FHP=null})),
  of:(m,sym)=>m?m[sym]||8:null,day:(r,h)=>r==null||!isFinite(r)||!(h>0)?null:r*24/h,
  p:(v,d=2)=>{const s=Math.abs(v*100).toFixed(d);return(+s===0?'':v>0?'+':'−')+s+'%'},one:r=>FUND.p(r,Math.abs(r)<1e-4?4:3),
  per:(r,h)=>(h>0?h+'시간마다 ':'정산 한 번에 ')+FUND.one(r),
  txt:(r,h)=>{const d=FUND.day(r,h);return d==null?FUND.per(r,h):`하루 ${FUND.p(d)} (${FUND.per(r,h)})`},
  /* 표 칸. 주기를 모르면 한 번치 뒤에 /회 */
  cell:(r,h)=>{if(r==null||!isFinite(r))return'–';const d=FUND.day(r,h),c=r>0?'up':r<0?'dn':'';return d==null?`<span class="${c}" title="정산 주기를 확인하지 못해서 한 번치를 적었어요">${FUND.one(r)}<span class="sm">/회</span></span>`:`<span class="${c}" title="${FUND.per(r,h)}, 하루에 ${24/h}번 정산해요">${FUND.p(d)}</span>${swingTag(r,h)}`},
  /* 코인 이름 옆 표시: 비용이 크면 하루 얼마인지, 아니면 어느 쪽이 붐비는지 */
  tag:(r,h)=>{if(r==null||!isFinite(r))return'';if(SWING(r,h))return swingTag(r,h);const d=FUND.day(r,h),a=Math.abs(d??r*3),[me,ot]=r<0?['숏','롱']:['롱','숏'];
    return d!=null&&a>=FUND.BIG?`<span class="tg wn" title="펀딩비가 ${FUND.per(r,h)}예요. 지금 값이 이어지면 ${me}을 들고 있는 동안 하루에 ${(a*100).toFixed(1)}%를 내고, ${ot}은 그만큼 받아요">${me} 비용 하루 ${(a*100).toFixed(1)}%</span>`:a>=FUND.CROWD?`<span class="tg" title="펀딩비 ${FUND.txt(r,h)}: ${me}이 붐벼서 ${me}이 내요">${me} 붐빔</span>`:''},
  /* 정산 기록 [{time 초, value %}]을 하루치로: 앞 정산과 몇 시간 떨어졌는지로 바꿔요 (중간에 주기가 바뀌어도 맞게) */
  hist:L=>L.map((x,i)=>{const a=L[i?i-1:i],b=L[i?i:i+1],h=a&&b?Math.max(1,Math.round((b.time-a.time)/3600)):8;return{...x,value:x.value*24/Math.min(h,24)}}),
  mid:L=>{const a=L.filter(v=>v!=null&&isFinite(v)).sort((x,y)=>x-y),n=a.length;return n?(a[(n-1)>>1]+a[n>>1])/2:null}};
/* 바이낸스 현물에 있는 코인 (1시간 저장). 못 받으면 '현물 없음'으로 넘기지 않고 멈춤: 현물 흐름을 모르면 조합 이름이 달라져요 */
const spotSyms=()=>memo('bin-spot-syms',36e5,async()=>(await fjson('https://api.binance.com/api/v3/ticker/price')).map(x=>x.symbol)).then(a=>new Set(a));
/* 후보 하나의 선물 200시간·현물 30시간 봉. 중간에 막히면 풀릴 때까지 기다렸다가 이어서 */
const candBars=(sym,ss,onWait)=>binTry(()=>Promise.all([fjson(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=1h&limit=200`),ss?fjson(`https://api.binance.com/api/v3/klines?symbol=${ss}&interval=1h&limit=30`).catch(e=>{if(e&&e.status===400)return null;throw e}):null]),3,onWait);
/* ---- 후보 점검(오늘의 후보·홈 공용): 바이낸스 USDT 무기한 코인 전체 → 24시간 ±4% 넘게 움직인 것만 봉을 받아 조합 계산.
   onProg(끝난 수, 전체 수, 막혀서 기다리는 중이면 true) ---- */
/* 주식·원자재·지수를 뺀 코인 무기한 선물 (6시간마다 새로) */
const binCoins=()=>memo('bin-coin-set',6*36e5,async()=>(await fjson('https://fapi.binance.com/fapi/v1/exchangeInfo')).symbols.filter(x=>x.underlyingType==='COIN'&&x.contractType==='PERPETUAL'&&x.status==='TRADING').map(x=>x.symbol)).then(a=>new Set(a));
async function candScan(onProg,force){const F='https://fapi.binance.com',H=3600e3;
  if(!force){const L=candLast();if(L&&Date.now()-L.t<3*60e3)return L}
  {const b=binBlock();if(b)throw binErr(b)}
  {const W=await candFromWorker(onProg);if(W)return W}
  const pool=async(items,k,fn)=>{let i=0;await Promise.all(Array.from({length:k},async()=>{while(i<items.length){const x=i++;await fn(items[x],x)}}))};
  const [TK,PR,SP,FH,COIN]=await Promise.all([fjson(`${F}/fapi/v1/ticker/24hr`),fjson(`${F}/fapi/v1/premiumIndex`).catch(()=>[]),spotSyms(),FUND.hours(),
    /* 주식·원자재·지수 무기한은 빼고 코인만 (exchangeInfo의 underlyingType) */
    binCoins().catch(()=>null)]);
  const FR=new Map(PR.map(x=>[x.symbol,+x.lastFundingRate]));
  const all=TK.filter(x=>/USDT$/.test(x.symbol)&&(!COIN||COIN.has(x.symbol))&&!/_/.test(x.symbol)&&!isStable(x.symbol)&&+x.quoteVolume>=5e5&&Date.now()-x.closeTime<6*H);
  const pick=all.filter(x=>Math.abs(+x.priceChangePercent)>=4),R=[];let dn=0,bad=0;
  await pool(pick,8,async x=>{try{const sym=x.symbol,base=symBase(sym),[K,S]=await candBars(sym,SP.has(base+'USDT')?base+'USDT':null,()=>onProg&&onProg(dn,pick.length,true));
      const M=setupCalc(K,S);if(M&&M.vr!=null){if(!M.k&&M.vr>=3)M.k='vol';if(M.k)R.push({sym,base,M,fr:FR.get(sym)??null,fh:FUND.of(FH,sym)})}}catch(e){bad++}
    dn++;onProg&&onProg(dn,pick.length)});
  if(bad>Math.max(3,pick.length*.1)){const b=binBlock();throw b?binErr(b):new Error(`${pick.length}종목 중 ${bad}종목을 받지 못했어요. 지난 결과를 그대로 둬요`)}
  const CM=await circMap(true);if(CM)await pool(R.filter(r=>r.M.k!=='vol'),6,async r=>{try{const circ=CM[r.base];if(!circ)return;const o=await binTry(()=>fjson(`${F}/fapi/v1/openInterest?symbol=${r.sym}`));r.oiC=+o.openInterest*(symScale(r.sym)||1)/circ;r.oiHi=r.oiC>=.047}catch(e){}});
  await candExtra(R);
  const out={t:Date.now(),all:all.length,chk:pick.length,R,circ:!!CM,bad};try{localStorage.setItem('od-cand-last',JSON.stringify(out))}catch(e){}
  await regimeNow();await candPull();candRecord(R);xRecord(R);return out}
/* 과열 코인을 '누가 끌었나'로 나눔 (연구 2026-12-03): 현물 주도는 꺾이는 쪽, 선물 주도는 더 가는 쪽, 선물 순매도는 근거 없음 */
const LEAD={spot:{n:'현물 주도',tone:'dn',tip:'현물이 끌고 간 급등: 과거에는 꺾이는 쪽. 페이드 숏 신호 대기 (급등 뒤 7일 안 142건, 승률 62%, +0.12R). 돌파 롱은 138건 −0.10R이라 쉬기'},
  fut:{n:'선물 주도',tone:'up',tip:'선물이 끌고 간 급등: 과거에는 더 가는 쪽. 숏은 쉬기 (페이드 숏 80건 −0.02R). 하루 버티면 롱 (160건, 승률 43%, 손절 10%·익절 20%로 +1.85%) 또는 일봉 돌파 롱 (46건 +0.51R)'},
  futNeg:{n:'선물 순매도',tone:'',tip:'오르는데 선물은 순매도: 롱·숏 모두 과거 성적이 마이너스. 쉬기'},
  mix:{n:'뚜렷하지 않음',tone:'',tip:'현물도 선물도 뚜렷하게 끌지 않음: 방향 근거 없음'}};
const leadOf=M=>!M||!SETUP[M.k]||SETUP[M.k].fam!=='H'?null:M.spotBuy?'spot':M.fcv!=null&&M.fcv>=.02?'fut':M.fcv!=null&&M.fcv<0?'futNeg':'mix';
const leadTag=M=>{const k=typeof M==='string'?M:leadOf(M),L=LEAD[k];return L?`<span class="tg ${L.tone}" title="${L.tip}">${L.n}</span>`:''};
const candLast=()=>{try{const c=JSON.parse(localStorage.getItem('od-cand-last')||'null');return c&&Array.isArray(c.R)?c:null}catch(e){return null}};
/* 후보 기록: {b 코인,s 심볼,k 조합,t 뜬 시각,p 가격,o1,o3,mx,mn, w 워커가 적음, f 나중에 채움}. 같은 코인·같은 방향(fam)은 72시간에 한 번. 최근 CAP건까지 */
const candLog=()=>{try{return JSON.parse(localStorage.getItem('od-cand-log')||'[]')||[]}catch(e){return[]}};
/* 결과를 늦게 채울 때: 그 사이 새로 적힌 기록을 지우지 않게, 저장된 기록에서 같은 줄을 찾아 값만 넣어요 */
const candPatch=(key,A,cols,id)=>{const m=new Map(A.map(x=>[id(x),x])),L=LS.get(key,[]);for(const y of L){const x=m.get(id(y));if(x)for(const c of cols)if(x[c]!==undefined)y[c]=x[c]}LS.set(key,L);return L};
const candSave=L=>LS.set('od-cand-log',mTop(L,CAP['od-cand-log']));
const candNear=(L,b,k,t)=>L.some(y=>y.b===b&&SETUP[y.k]?.fam===SETUP[k].fam&&Math.abs(y.t-t)<72*3600e3);
/* 워커가 쌓아 둔 반등 후보 기록(/candlog)을 이 기기 기록에 합침. 같은 코인·같은 방향이 72시간 안에 있으면 건너뜀 */
function candMerge(W){try{if(!Array.isArray(W))return 0;let L=candLog(),n=0;const c=LS.get('od-cand-clr',{}).t||0;
    for(const x of W){if(!x||!x.b||!SETUP[x.k]||!(x.t>c)||!(x.p>0)||candNear(L,x.b,x.k,x.t))continue;L.push({b:x.b,s:x.s,k:x.k,t:x.t,p:x.p,w:1,ld:x.ld||undefined});n++}
    if(n)candSave(L);return n}catch(e){return 0}}
async function candPull(){const w=workerCfg();if(!w)return 0;try{const r=await fetch(w.url.replace(/\/+$/,'')+'/candlog',{headers:{'x-key':w.key}});if(!r.ok)return 0;return candMerge(await r.json())}catch(e){return 0}}
/* 워커가 시장을 훑고 있으면(/scan 의 hb가 40분 안) 브라우저는 시장 전체를 훑지 않고, 워커가 최근 24시간에 적은 코인만 지금 값으로 다시 계산 */
async function candFromWorker(onProg){const w=workerCfg();if(!w)return null;let D;try{const r=await fetch(w.url.replace(/\/+$/,'')+'/scan',{headers:{'x-key':w.key}});if(!r.ok)return null;D=await r.json()}catch(e){return null}
  if(!D||!D.hb||!Array.isArray(D.log)||Date.now()-D.hb.t>40*60e3)return null;const F='https://fapi.binance.com',now=Date.now();
  const COIN=await binCoins().catch(()=>null);
  const LOGS=D.log.filter(x=>x&&x.s&&(!COIN||COIN.has(x.s))&&!isStable(x.s));candMerge(LOGS);
  const syms=[...new Set(LOGS.filter(x=>now-x.t<24*36e5).map(x=>x.s))],R=[];let dn=0,bad=0;
  const [PR,SP,FH]=await Promise.all([fjson(`${F}/fapi/v1/premiumIndex`).catch(()=>[]),syms.length?spotSyms():new Set(),FUND.hours()]);const FR=new Map(PR.map(x=>[x.symbol,+x.lastFundingRate]));
  let qi=0;await Promise.all(Array.from({length:6},async()=>{while(qi<syms.length){const sym=syms[qi++];try{const base=symBase(sym),[K,S]=await candBars(sym,SP.has(base+'USDT')?base+'USDT':null,()=>onProg&&onProg(dn,syms.length,true));
      const M=setupCalc(K,S);if(M&&M.vr!=null){if(!M.k&&M.vr>=3)M.k='vol';if(M.k)R.push({sym,base,M,fr:FR.get(sym)??null,fh:FUND.of(FH,sym)})}}catch(e){bad++}dn++;onProg&&onProg(dn,syms.length)}}));
  if(bad>Math.max(2,syms.length*.2)){const b=binBlock();throw b?binErr(b):new Error(`${syms.length}종목 중 ${bad}종목을 받지 못했어요. 지난 결과를 그대로 둬요`)}
  const CM=await circMap(true);if(CM)await Promise.all(R.filter(r=>r.M.k!=='vol').map(async r=>{try{const circ=CM[r.base];if(!circ)return;const o=await binTry(()=>fjson(`${F}/fapi/v1/openInterest?symbol=${r.sym}`));r.oiC=+o.openInterest*(symScale(r.sym)||1)/circ;r.oiHi=r.oiC>=.047}catch(e){}}));
  await candExtra(R);
  const out={t:Date.now(),all:D.hb.n,chk:syms.length,R,circ:!!CM,src:'worker',hb:D.hb.t,bad};try{localStorage.setItem('od-cand-last',JSON.stringify(out))}catch(e){}await regimeNow();xRecord(R);return out}
function candRecord(R){const now=Date.now();let L=candLog(),ch=false;for(const r of R){if(!r.M.k||!SETUP[r.M.k]||candNear(L,r.base,r.M.k,now))continue;L.push({b:r.base,s:r.sym,k:r.M.k,t:now,p:r.M.p,ld:leadOf(r.M)||undefined});ch=true}
  if(ch)candSave(L);const c=candCov();if(c&&now-c.t<100*60e3)LS.set('od-cand-cov',{...c,t:now})}
/* ---- 빈 시간 채우기: 위 기록은 사이트가 열려 있을 때 본 것만 남아서 안 연 날이 비었어요. 그 시간을 바이낸스 봉으로 되짚어, 조합이 처음 걸린 1시간 봉을 찾아 넣어요.
   1) 코인마다 8시간 봉으로 거래량과 가격이 그만큼 움직인 때가 있었는지 거르고 (넉넉히 셈해도 3배·5배와 5%가 안 되면 조합에 걸릴 수 없어요)
   2) 있었던 코인만 1시간 봉을 받아 한 시간씩 setupCalc. 사흘이 지난 것은 결과까지 같이 채워요.
   조건을 고정한 2026-12-03부터, 길어야 최근 30일. 차트 사이트 몫을 남기려고 1분에 한도의 4분의 1 안팎만 쓰면서 천천히.
   od-cand-cov {a 여기부터, t 여기까지 빠짐없음} · od-cand-fill {a, b, n 처음 코인 수, q 8시간 봉을 아직 안 본 심볼, L [[심볼, 볼 시각 시작, 끝]]}: 중간에 닫아도 다음에 이어서 해요 ---- */
const LOG0=Date.UTC(2026,11,2,15),XLOG0=Date.UTC(2026,11,6,15);
const candCov=()=>{const c=LS.get('od-cand-cov',null);if(!(c&&c.t>0))return null;const L=candLog();/* 꽉 차서 옛 기록이 밀려났으면 남은 기록부터 */return L.length<CAP['od-cand-log']?c:{...c,a:Math.max(c.a,L.at(-1).t)}};
/* 빈 시간이 몇 시간인지. 한 번도 안 채웠으면 처음부터 */
const candGap=()=>{const c=candCov(),e=Math.floor(Date.now()/36e5)*36e5,a=Math.max(LOG0,e-30*864e5,c?c.t:0);return{a,b:e,h:Math.max(0,Math.round((e-a)/36e5)),c}};
let FILLP=null,FILLQ=null;addEventListener('pagehide',()=>{if(FILLQ)FILLQ()});
function candFill(onProg,min=12){if(FILLP)return FILLP;const g=candGap();if(g.h<min||binBlock()||Date.now()-(+LS.get('od-cand-fill-at',0)||0)<30e3)return Promise.resolve(null);
  /* 바이낸스가 막혀서 기다리는 동안에도 자리를 지켜요 */const hb=setInterval(()=>LS.set('od-cand-fill-at',Date.now()),10e3);
  return FILLP=candFill0(g,onProg||(()=>{})).finally(()=>{clearInterval(hb);FILLP=FILLQ=null;try{localStorage.removeItem('od-cand-fill-at')}catch(e){}})}
async function candFill0(g,onProg){const F='https://fapi.binance.com',H=36e5,beat=()=>LS.set('od-cand-fill-at',Date.now());beat();
  const [SP,COIN]=await Promise.all([spotSyms(),memo('bin-coin-set',6*36e5,async()=>(await fjson(`${F}/fapi/v1/exchangeInfo`)).symbols.filter(x=>x.underlyingType==='COIN'&&x.contractType==='PERPETUAL'&&x.status==='TRADING').map(x=>x.symbol))]);
  let S=LS.get('od-cand-fill',null),add=0,bad=0;if(!(S&&S.a===g.a&&g.b-S.b<24*H&&Array.isArray(S.q)&&Array.isArray(S.L))){const q=COIN.filter(s=>/USDT$/.test(s)&&!/_/.test(s)&&!isStable(s));S={a:g.a,b:g.b,n:q.length,q,L:[]}}
  /* 묻는 중인 것(ask)도 남은 줄에 넣어 저장해서, 묻다가 닫아도 빠지지 않게. 닫을 때는 자리를 비워 다른 탭이 바로 이어받게. 그 사이 다른 탭이 다 채웠으면 그만둬요 */
  const ask=new Set(),keep=()=>{const A=[...ask];LS.set('od-cand-fill',{...S,q:[...A.filter(x=>!Array.isArray(x)),...S.q],L:[...A.filter(Array.isArray),...S.L]})},
    each=async(A,fn)=>{let k=0;await Promise.all([1,2,3].map(async()=>{while(A.length){if(LS.get('od-cand-cov',{}).t>=S.b){A.length=0;break}const x=A.shift();ask.add(x);beat();let w=1;
      try{w=await fn(x)||1;ask.delete(x)}catch(e){ask.delete(x);if(e&&e.binBlock){A.unshift(x);keep();throw e}if(!e||e.status!==400){A.push(x);if(++bad>12){keep();throw e}}}
      if(++k%20===0)keep();onProg(S);await new Promise(r=>setTimeout(r,w*250))}}))};
  FILLQ=()=>{keep();try{localStorage.removeItem('od-cand-fill-at')}catch(e){}};
  keep();onProg(S);
  /* 1) 8시간 봉: i째 봉 안에서 끝나는 24시간은 i-3~i째 봉에 걸치고, 그 앞 7일에는 i-23~i-4째 봉이 통째로 들어가요. 24시간 전 가격은 i-3째 봉 안에 있어요 */
  await each(S.q,async sym=>{const n=Math.ceil((S.b-S.a)/(8*H))+25,K=await binTry(()=>fjson(`${F}/fapi/v1/klines?symbol=${sym}&interval=8h&limit=${n}`));let lo=0,hi=0;
    for(let i=3;i<K.length;i++){const t=+K[i][0],sum=(a,b)=>{let s=0;for(let j=Math.max(0,a);j<=b;j++)s+=+K[j][7];return s};if(t+8*H<=S.a||t>=S.b)continue;const v=sum(i-3,i),b=sum(i-23,i-4)/7,p=K[i-3];
      if(v>=5e5&&(v>=3*b&&K[i][3]/p[2]<=.95||v>=5*b&&K[i][2]/p[3]>=1.05)){if(!lo)lo=t;hi=t+8*H}}
    if(lo)S.L.push([sym,Math.max(S.a,lo),Math.min(S.b,hi)]);return n<100?1:2});
  /* 2) 1시간 봉: 봉이 닫힌 시각마다 그때까지의 200개로 계산. 기록 시각은 그 봉이 닫힌 때라 1일 뒤·3일 뒤는 정확히 24개·72개 뒤 봉이에요 */
  await each(S.L,async([sym,lo,hi])=>{const st=lo-200*H,n=Math.min(1000,Math.round((Math.min(S.b,hi+73*H)-st)/H)+1),base=symBase(sym);
    const K=(await binTry(()=>fjson(`${F}/fapi/v1/klines?symbol=${sym}&interval=1h&startTime=${st}&limit=${n}`))).filter(k=>+k[6]<Date.now()),E=[],L0=candLog().filter(x=>x.b===base);let sp;
    for(let i=48;i<K.length;i++){const t=+K[i][6];if(t<=lo||t>hi)continue;const KS=K.slice(Math.max(0,i-199),i+1),M0=setupCalc(KS,null);if(!M0||!M0.k||M0.v24<5e5||candNear(E,base,M0.k,t)||candNear(L0,base,M0.k,t))continue;
      if(sp===undefined)sp=SP.has(base+'USDT')?await binTry(()=>fjson(`https://api.binance.com/api/v3/klines?symbol=${base}USDT&interval=1h&startTime=${lo-30*H}&limit=${Math.min(1000,Math.round((hi-lo)/H)+32)}`).catch(e=>{if(e&&e.status===400)return null;throw e})):null;
      const M=setupCalc(KS,sp&&sp.filter(k=>+k[0]>+K[i][0]-24*H&&+k[0]<=+K[i][0])),r=v=>Math.round((v/M.p-1)*1e5)/1e5,x={b:base,s:sym,k:M.k,t,p:M.p,f:1,ld:leadOf(M)||undefined};
      if(K[i+24])x.o1=r(+K[i+24][4]);if(K[i+72]){const W=K.slice(i+1,i+73);x.o3=r(+K[i+72][4]);x.mx=r(Math.max(...W.map(k=>+k[2])));x.mn=r(Math.min(...W.map(k=>+k[3])))}
      E.push(x);if(SETUP[M.k].fam==='H'&&t>=XLOG0){const R=[{sym,base,M,at:t}];await candExtra(R);xRecord(R)}}
    if(E.length){const L=candLog();for(const x of E)if(!candNear(L,x.b,x.k,x.t)){L.push(x);add++}candSave(L)}
    return n<100?1:n<500?2:5});
  const c=candCov(),on=c&&c.t>=S.a;LS.set('od-cand-cov',{a:on?c.a:S.a,t:on?Math.max(c.t,S.b):S.b});try{localStorage.removeItem('od-cand-fill')}catch(e){}return{add,a:S.a,b:S.b}}
/* 사이트에 없던 데이터 (연구 2026-12-07, study.html#s1207x): 과열 코인에만 롱숏 비율·빗썸 프리미엄을 붙임.
   dv = 바이낸스 상위 트레이더 포지션 롱 비중 − 전체 계정 롱 비중 (5분 값), ga = 전체 계정 롱 비중, gb = 바이비트 계정 롱 비중 (1시간 값),
   pr = 빗썸 원화 값 ÷ 빗썸 테더 값 ÷ 바이낸스 선물 값 − 1 (±15% 넘게 벌어지면 다른 코인으로 보고 버림), bt = 빗썸 원화 마켓에 있나.
   r.at이 있으면(빈 시간 채우기) 지금 값이 아니라 그때 값으로: 빗썸은 그때 닫힌 1시간 봉 (to는 한국 시각, 그 시각 앞의 봉까지) */
const btAt=async(m,t)=>{const k=(await fjson(`https://api.bithumb.com/v1/candles/minutes/60?market=${m}&count=1&to=${new Date(t+1+9*36e5).toISOString().slice(0,19)}`))[0];return k&&t-Date.parse(k.candle_date_time_utc+'Z')<3*36e5?+k.trade_price:null};
async function candExtra(R){const F='https://fapi.binance.com',HR=R.filter(r=>SETUP[r.M.k]?.fam==='H');if(!HR.length)return;
  const BT=await memo('bt-krw-mk',6*36e5,async()=>(await fjson('https://api.bithumb.com/v1/market/all?isDetails=false')).map(x=>x.market).filter(m=>/^KRW-/.test(m))).then(a=>new Set(a)).catch(()=>null);
  const KP=new Map();if(BT&&HR.some(r=>!r.at)){const want=['KRW-USDT',...new Set(HR.map(r=>'KRW-'+r.base))].filter(m=>BT.has(m));try{for(const x of await fjson('https://api.bithumb.com/v1/ticker?markets='+want.join(',')))KP.set(x.market,+x.trade_price)}catch(e){}}
  const sh=v=>{v=+v;return v>0?v/(1+v):null};let i=0;
  await Promise.all(Array.from({length:3},async()=>{while(i<HR.length){const r=HR[i++],X={},at=r.at;
    try{const e=at?'&endTime='+at:'',[a,b]=await binTry(()=>Promise.all([fjson(`${F}/futures/data/topLongShortPositionRatio?symbol=${r.sym}&period=5m&limit=1${e}`),fjson(`${F}/futures/data/globalLongShortAccountRatio?symbol=${r.sym}&period=5m&limit=1${e}`)]));
      const tp=sh(a?.[0]?.longShortRatio),ga=sh(b?.[0]?.longShortRatio);if(tp!=null&&ga!=null){X.dv=tp-ga;X.ga=ga}}catch(e){}
    try{const y=await fjson(`https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${r.sym}&period=1h&limit=1${at?`&startTime=${at-3*36e5}&endTime=${at}`:''}`),g=+y?.result?.list?.[0]?.buyRatio;if(g>0)X.gb=g}catch(e){}
    if(BT){const m='KRW-'+r.base;let kp=KP.get(m),ut=KP.get('KRW-USDT');if(!BT.has(m))X.bt=0;else if(at)try{[kp,ut]=await Promise.all([btAt(m,at),btAt('KRW-USDT',at)])}catch(e){}
      if(BT.has(m)&&kp>0&&ut>0){const pm=kp/ut*symScale(r.sym)/r.M.p-1;if(Math.abs(pm)<=.15){X.bt=1;X.pr=pm}}}
    r.X=X}}))}
/* 새 데이터 조건: 연구에서 앞·뒤 두 기간 같은 방향이었던 것만. ref = [거래 수, 승률 %, 거래당 %, 앞, 뒤] (비용 0.15%·실제 펀딩 포함, 과거 통계).
   avoid = 피할 쪽(그 거래가 두 기간 모두 손실). 조건은 2026-12-07 고정: 실전 기록이 쌓이는 동안 바꾸지 않음 */
const XTR={Sd:'꺾인 뒤 숏',Sn:'바로 숏',Ln:'추격 롱'},XTRD={Sd:'신호 뒤 48시간 안에 고점보다 10% 낮게 닫히면 숏 · 손절 15% · 2일 보유',Sn:'신호 때 값에 숏 · 손절 15% · 2일 보유',Ln:'신호 때 값에 롱 · 손절 10% · 익절 20% · 3일 보유'};
const XRULE={
  a6:{n:'큰 급등 + 현물 주도 + 큰손 덜 롱',d:'24시간 +20% 넘은 과열, 현물이 끌고, 상위 트레이더 롱 비중이 전체 계정보다 낮거나 같음',tr:'Sd',ref:[241,64,2.49,3.05,1.66],fit:r=>r.M.r24>=.2&&leadOf(r.M)==='spot'&&r.X?.dv!=null&&r.X.dv<=0},
  a9:{n:'큰 급등 + 큰손 10%p 넘게 더 롱',d:'24시간 +20% 넘은 과열, 상위 트레이더 롱 비중이 전체 계정보다 10%p 넘게 높음. 남는 폭이 얇아요',tr:'Ln',ref:[371,38,1.10,1.09,1.12],fit:r=>r.M.r24>=.2&&r.X?.dv>.1},
  b1:{n:'바이비트 계정 롱 60~70%',d:'과열인데 바이비트 계정의 60~70%가 롱',tr:'Sn',ref:[1236,60,.66,.91,.26],fit:r=>r.X?.gb>=.6&&r.X.gb<.7},
  a5:{n:'큰 급등 + 큰손 더 롱',d:'24시간 +20% 넘은 과열, 상위 트레이더 롱 비중이 전체 계정보다 높음',tr:'Sd',avoid:1,ref:[773,47,-1.06,-.91,-1.34],fit:r=>r.M.r24>=.2&&r.X?.dv>0},
  c2:{n:'빗썸 프리미엄 1% 이상',d:'빗썸 원화 값이 바이낸스보다 1% 넘게 비쌈',tr:'Ln',avoid:1,ref:[351,27,-1.19,-1.50,-.33],fit:r=>r.X?.pr>=.01}};
const xRules=r=>r&&r.X&&SETUP[r.M.k]?.fam==='H'?Object.keys(XRULE).filter(k=>{try{return XRULE[k].fit(r)}catch(e){return false}}):[];
/* 새 데이터 조건 기록: {b,s,r 조건,t,p,dv,gb,pr,r24}. 같은 코인·같은 조건은 72시간에 한 번. 결과(v)는 후보 화면이 98시간 뒤 1시간 봉으로 채움 */
const xLog=()=>{try{return JSON.parse(localStorage.getItem('od-cand-xlog')||'[]')||[]}catch(e){return[]}};
function xRecord(R){let L=xLog(),ch=false;for(const r of R)for(const k of xRules(r)){const t=r.at||Date.now();if(L.some(x=>x.b===r.base&&x.r===k&&Math.abs(t-x.t)<72*3600e3))continue;
    L.push({b:r.base,s:r.sym,r:k,t,p:r.M.p,dv:r.X.dv,gb:r.X.gb,pr:r.X.pr,r24:r.M.r24,f:r.at?1:undefined});ch=true}
  if(ch)LS.set('od-cand-xlog',mTop(L,CAP['od-cand-xlog']))}
/* 바이낸스 선물 이름과 CoinGecko 심볼이 다른 코인. 같은 심볼이 여럿이어도 아래 가격 비교로 가려요 */
const CGSYM={RAYSOL:'RAY',BEAMX:'BEAM',LUNA2:'LUNA',RONIN:'RON',SPORTFUN:'FUN',AIGENSYN:'AI',BROCCOLI714:'BROCCOLI',BROCCOLIF3B:'BROCCOLI'};
/* 유통량(CoinGecko). 하루 한 번만 받아 이 기기에 저장. cachedOnly면 저장본만(오래됐어도).
   시총 상위 1250개를 받고, 바이낸스 선물에 있는데 거기 없는 코인은 심볼로 따로 물어요. 심볼이 같은 코인이 여럿이면 가격이 바이낸스 선물의 24시간 저가~고가 안(위아래로 20% 여유)에 있는 것 중 지금 값과 가장 가까운 코인을 골라요(차이가 5% 안쪽으로 비슷하면 시총이 큰 쪽).
   한국 거래소에서만 크게 뛴 코인은 CoinGecko 값이 그 밖으로 나가기도 해서, 시총 상위 목록에 있거나 지난번에 고른 코인이면 절반~두 배까지 봐요. 그래도 없으면 비워 둬요.
   고른 코인의 id는 토큰 주소를 찾을 때 써요 (circIds). CoinGecko는 1분에 대여섯 번만 받아 주고 거절한 것도 횟수에 넣어서, 11초마다 하나씩 부르고 막히면 바로 다시 하지 않고 30초 쉬어요.
   끝내 못 받은 묶음이 있으면 그 코인은 전에 알던 값을 남기고 한 시간 뒤에 다시 받아요 */
let CMP=null;
async function circMap(cachedOnly){let c=null;try{c=JSON.parse(localStorage.getItem('od-circ')||'null')}catch(e){}
  if(c&&Date.now()-c.t<24*36e5&&(c.i||cachedOnly))return c.m;if(cachedOnly)return c?c.m:null;return CMP||(CMP=circMap0(c).finally(()=>{CMP=null}))}
async function circMap0(c){const L={},nap=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;
  const get=async(q,top)=>{if(bad>1)return;let ok=false;for(let n=0;n<4&&!ok;n++)try{const r=await tfetch('https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&per_page=250&'+q);if(!r.ok)throw 0;for(const x of await r.json()||[]){const k=String(x.symbol).toUpperCase();(L[k]=L[k]||[]).push([+x.circulating_supply||0,+x.current_price||0,x.id,top])}ok=true}catch(e){await nap(3e4)}if(!ok)bad++;await nap(11e3)};
  for(let pg=1;pg<=5;pg++)await get('order=market_cap_desc&page='+pg,1);
  if(Object.keys(L).length<300)return c?c.m:null;
  const P={};try{for(const x of await fjson('https://fapi.binance.com/fapi/v1/ticker/24hr'))if(/USDT$/.test(x.symbol)&&+x.lowPrice>0)P[symBase(x.symbol)]=[x.lowPrice,x.highPrice,x.lastPrice].map(v=>v/symScale(x.symbol))}catch(e){}
  const at=k=>CGSYM[k]||k,was=c&&c.i||{},near=(k,lo,hi,top)=>{const [a,b,z]=P[k],far=x=>Math.round(Math.abs(Math.log(x[1]/z))*20);return(L[at(k)]||[]).filter(x=>x[1]>=a*lo&&x[1]<=b*hi&&(!top||x[3]||x[2]===was[k])).sort((x,y)=>far(x)-far(y))[0]};
  const no=[...new Set(Object.keys(P).filter(k=>!near(k,.8,1.2)).map(k=>at(k).toLowerCase()))];for(let i=0;i<no.length;i+=50)await get('include_tokens=all&symbols='+encodeURIComponent(no.slice(i,i+50).join(',')));
  const m={},i={};for(const [k,A] of Object.entries(L)){const g=!P[k]&&A.find(x=>x[0]);if(g)m[k]=g[0]}for(const k in P){const g=near(k,.8,1.2)||near(k,.5,2,1);if(g){i[k]=g[2];if(g[0])m[k]=g[0]}}
  if(bad&&c){for(const k in c.m)m[k]??=c.m[k];for(const k in c.i||{})i[k]??=c.i[k]}
  try{localStorage.setItem('od-circ',JSON.stringify({t:Date.now()-(bad?23*36e5:0),m,i:Object.keys(i).length?i:c&&c.i||i}))}catch(e){}return m}
const circIds=()=>{try{const i=JSON.parse(localStorage.getItem('od-circ')||'null').i;return Object.keys(i).length?i:null}catch(e){return null}};
/* ---- 언락 요약 (od-unlock-sum): 앞으로 90일 안에 한 번에 풀리는 $10만 이상 물량. 언락 페이지와 홈·오늘의 후보·한눈에·진입 전 점검 등이 같은 목록을 써요.
   {v:2, t 받은 시각, e:[[심볼, 풀리는 시각, 달러 가치, 유통량 대비 %, 그때 가격], …]} ---- */
const UNL_U='https://defillama-datasets.llama.fi/emissionsIndex';let UNL_R='',UNL_O=null;
/* DefiLlama 언락 목록 전체 (약 23MB). maxAge 안에 받아 둔 저장본이 있으면 요청하지 않아요. onMB(받은 MB) */
async function unlockIndex(maxAge=6*36e5,onMB){let c=null;try{c=await caches.open('od-unlock-v1');const hit=await c.match(UNL_U);if(hit&&Date.now()-(+hit.headers.get('x-saved')||0)<maxAge)return await hit.json()}catch(e){}
  onMB&&onMB(0);const r=await fetch(UNL_U);if(!r.ok)throw new Error('HTTP '+r.status);let tx='';
  if(r.body&&r.body.getReader){const rd=r.body.getReader(),dec=new TextDecoder();let got=0,last=0;for(;;){const {value,done}=await rd.read();if(done)break;got+=value.length;tx+=dec.decode(value,{stream:true});if(got-last>1e6){last=got;onMB&&onMB(got/1e6)}}tx+=dec.decode()}else tx=await r.text();
  const d=JSON.parse(tx);try{if(c)await c.put(UNL_U,new Response(tx,{headers:{'x-saved':String(Date.now()),'content-type':'application/json'}}))}catch(e){}return d}
function unlockSave(idx){const now=Date.now(),lim=now+90*864e5,E=[];
  for(const x of idx.data||[]){const tp=x.tokenPrice&&x.tokenPrice[0],s=String(tp?.symbol||'').toUpperCase(),p=+tp?.price;if(!s||!(p>0))continue;
    for(const e of x.unlockEvents||[]){const t=e.timestamp*1000,a=+e.summary?.totalTokensCliff;if(!(t>=now&&t<=lim&&a*p>=1e5))continue;E.push([s,t,Math.round(a*p),x.circSupply>0?+(a/x.circSupply*100).toFixed(2):null,+p.toPrecision(5)])}}
  E.sort((a,b)=>a[1]-b[1]);try{localStorage.setItem('od-unlock-sum',JSON.stringify({v:2,t:now,e:E.slice(0,600)}))}catch(e){}dispatchEvent(new Event('od-unlock'))}
const unlockGet=()=>{try{const r=localStorage.getItem('od-unlock-sum')||'';if(r!==UNL_R){UNL_R=r;UNL_O=r?JSON.parse(r):null}return UNL_O&&Array.isArray(UNL_O.e)?UNL_O:null}catch(e){return null}};
/* 유통량은 곳마다 다르게 세요: DefiLlama는 재단이 들고 있는 것까지 넣기도 하고, CoinGecko가 늦게 고치기도 해요 (2026-12-24에 30일 안 언락 35건 중 10건이 25% 넘게 달랐음).
   그래서 둘 다 계산해서 많이 다르면 '0.72~1.9%'처럼 같이 보여 주고, 큰 언락인지는 큰 쪽으로 봐요. CoinGecko 유통량은 바이낸스 선물과 가격까지 맞춰 고른 코인(circIds)의 것만 */
let CGR='',CGO=null;const cgCirc=b=>{try{const r=localStorage.getItem('od-circ')||'';if(r!==CGR){CGR=r;CGO=r?JSON.parse(r):null}return CGO&&CGO.i&&CGO.i[b]&&CGO.m[b]||0}catch(e){return 0}};
/* a DefiLlama 유통량 대비 %, b CoinGecko 유통량 대비 % → {p 큰 쪽, lo 작은 쪽, a, b}. 둘 다 모르면 null */
const uBoth=(a,b)=>{const L=[a,b].filter(v=>v>0);return L.length?{p:Math.max(...L),lo:Math.min(...L),a,b}:null},uFar=u=>u.p>u.lo*1.25,uShare=u=>(uFar(u)&&uPct(u.lo)!==uPct(u.p)?uPct(u.lo)+'~':'')+uPct(u.p)+'%';
/* 저장된 언락 하나의 비율. 코인 가격(price)을 알아서 같은 코인인지 맞춰 봤을 때만 CoinGecko 것도 */
const uEv=([s,,v,p,x],price)=>{const c=price>0&&x>0?cgCirc(s):0;return uBoth(p,c?v/x/c*100:null)};
/* 이 코인의 큰 언락 하루: 30일 안에 유통량의 1% 이상, 또는 90일 안에 10% 이상 풀리는 날 중 비율이 가장 큰 날. 같은 날 것은 더해요.
   심볼만 같은 다른 코인을 거르려고, 가격을 알면 1.6배 넘게 다른 것은 버려요. {t, v 달러, p·lo·a·b %, d 며칠 뒤} */
function unlockBig(base,price){const U=unlockGet();if(!U)return null;const now=Date.now(),day=t=>new Date(t).setHours(0,0,0,0),D=new Map();
  for(const e of U.e){const [s,t,v,,x]=e;if(s!==base||t<now||price>0&&x>0&&(price/x>1.6||x/price>1.6))continue;const z=uEv(e,price);if(!z)continue;const k=day(t),o=D.get(k)||D.set(k,{t,v:0,a:0,b:0}).get(k);o.v+=v;o.a+=z.a||0;o.b+=z.b||0}
  return[...D.values()].map(o=>({...o,...uBoth(o.a,o.b),d:Math.round((day(o.t)-day(now))/864e5)})).filter(o=>o.d<=30&&o.p>=1||o.p>=10).sort((a,b)=>b.p-a.p||a.t-b.t)[0]||null}
const uPct=p=>p>=10?p.toFixed(0):p>=1?p.toFixed(1):p.toFixed(2),uUsd=v=>'$'+(v>=1e9?(v/1e9).toFixed(2)+'B':v>=1e7?(v/1e6).toFixed(0)+'M':v>=1e6?(v/1e6).toFixed(1)+'M':(v/1e3).toFixed(0)+'K'),uIn=u=>u.d?u.d+'일 뒤':'오늘';
const unlockTxt=u=>{const d=new Date(u.t);return`${d.getMonth()+1}월 ${d.getDate()}일(${uIn(u)})에 유통량의 ${uShare(u)}, 약 ${uUsd(u.v)}어치가 한 번에 풀려요. ${u.a>0&&u.b>0&&uFar(u)?`유통량을 다르게 세서 DefiLlama로는 ${uPct(u.a)}%, CoinGecko로는 ${uPct(u.b)}%예요. `:''}DefiLlama가 정리한 일정이라 실제와 다를 수 있어요`};
const unlockTag=(base,price)=>{const u=unlockBig(base,price);return u?`<span class="tg od-ul" title="${esc(unlockTxt(u))}">언락 ${uIn(u)} ${uShare(u)}</span>`:''};
/* 목록이 없거나 하루가 지났으면 화면을 연 뒤 조용히 새로 받아요. 약 23MB라 마우스가 있는 기기(PC)에서만. 폰과 데이터 절약 모드는 언락 페이지를 열 때만 받아요 */
function unlockRefresh(){flowGet().catch(()=>{});const U=unlockGet(),c=navigator.connection;if(U&&U.v===2&&Date.now()-U.t<864e5||c&&(c.saveData||c.type==='cellular')||matchMedia('(hover:none)').matches)return;
  setTimeout(async()=>{try{const k='od-unlock-try';if(document.hidden||Date.now()-(+localStorage.getItem(k)||0)<10*6e4)return;localStorage.setItem(k,String(Date.now()));unlockSave(await unlockIndex(864e5))}catch(e){}},6000)}
/* ---- 거래소 입금 폭증 ---- 깃허브가 하루에 두 번 계산해서(tools/flow.py) data 가지에 올려 둔 파일을 읽어요. 이더리움이나 Base에 있는 바이낸스 선물 코인만 있어요.
   flow.json {t 계산한 때, d 마지막 날(UTC 하루), n 코인 수, ev 최근 14일의 입금 폭증 [{b, d, i 들어온 양 %(유통량의), x 평소의 몇 배, o 나간 양 %, r 그날 가격 %, l·h·c 그 뒤 사흘의 저점·고점·끝 %}], c {코인: [평소 하루 입금 %, 마지막 날 입금 %, 출금 %, 토큰 주소 앞 8자리]}}
   flow-log.json은 1년 치 입금 폭증, flow/코인.json은 1년 치 하루하루 {a 이더리움 토큰 주소, ba Base 토큰 주소(있을 때만), s 유통량, d 첫날, i [입금], o [출금]}. 두 체인에 다 있으면 더한 양이에요
   이 기기 저장: od-flow (flow.json과 at 받은 때). 한 시간에 한 번만 새로 받고, 새로 받으면 'od-unlock'을 보내서 코인 옆 표시를 다시 그려요 ---- */
const FLOWU=['https://raw.githubusercontent.com/wuho94551-cloud/onchain-dash/data/','https://cdn.jsdelivr.net/gh/wuho94551-cloud/onchain-dash@data/'];
async function flowFile(f){let er;for(const u of FLOWU)try{const r=await tfetch(u+f,{},12e3);if(r.ok)return await r.json();er=new Error(r.status===404?'아직 계산한 파일이 없어요':'HTTP '+r.status)}catch(e){er=e}throw er}
let FLR='',FLO=null,FLP=null;const flowLast=()=>{try{const r=localStorage.getItem('od-flow')||'';if(r!==FLR){FLR=r;FLO=r?JSON.parse(r):null}return FLO&&Array.isArray(FLO.ev)?FLO:null}catch(e){return null}};
function flowGet(){const c=flowLast();if(c&&Date.now()-c.at<36e5)return Promise.resolve(c);
  return FLP||(FLP=flowFile('flow.json').then(o=>{LS.set('od-flow',{...o,at:Date.now()});dispatchEvent(new Event('od-unlock'));return flowLast()}).catch(e=>{if(!c)throw e;LS.set('od-flow',{...c,at:Date.now()-50*6e4});return c}).finally(()=>{FLP=null}))}
/* 하루(UTC)는 한국 시간 아침 9시부터 다음 날 아침 9시까지. 시험에서 결과를 본 때(그날이 끝나고 5시간 뒤부터 사흘)까지를 '지금 떠 있는 것'으로 봐요 */
const flowAt=e=>Date.parse(e.d)+29*36e5,flowOn=e=>Date.now()<flowAt(e)+72*36e5,flowDay=e=>`${+e.d.slice(5,7)}월 ${+e.d.slice(8)}일`,flowX=x=>x>=1000?'1,000배 넘게':x>=10?Math.round(x)+'배':x.toFixed(1)+'배',flowOf=b=>{const F=flowLast();return F&&F.ev.find(e=>e.b===b&&flowOn(e))||null};
/* 1년 시험(flow.html): 들어온 양이 평소의 몇 배인지에 따라 사흘 안에 15% 넘게 빠진 비율과, 같은 날 비슷한 코인의 비율 */
const flowOdds=x=>x>=50?[38,18]:x>=20?[32,18]:[22,15];
const flowTxt=e=>{const[a,b]=flowOdds(e.x);return`${flowDay(e)} 하루 동안 거래소로 유통량의 ${uPct(e.i)}%가 들어왔어요 (평소의 ${flowX(e.x)}). 이만큼 들어온 뒤 사흘 안에 15% 넘게 빠진 적이 ${a}%로 비슷한 코인(${b}%)보다 많았어요. 크게 오른 적도 많아서, 방향보다 크게 흔들릴 수 있다는 뜻이에요`};
const flowTag=b=>{const e=flowOf(b);return e?`<span class="tg" title="${esc(flowTxt(e))}">입금 폭증 ${e.d.slice(5).replace('-','/')}</span>`:''};
/* 1시간 봉(바이낸스 klines 모양)으로 조합 계산. K 선물(192개↑ 권장), S 현물(없으면 null) */
function setupCalc(K,S){const n=K?K.length:0;if(n<49)return null;const q=k=>+k[7],tb=k=>+k[10],c=k=>+k[4],sum=a=>a.reduce((x,y)=>x+y,0);
  const L=K.slice(-24),P=K.slice(-192,-24),v24=sum(L.map(q)),vb=P.length>=72?sum(P.map(q))/(P.length/24):null,vr=vb>0?v24/vb:null;
  const p=c(K[n-1]),r24=p/c(K[n-25])-1,r7=n>=169?p/c(K[n-169])-1:null,fNet=sum(L.map(k=>2*tb(k)-q(k))),fcv=v24>0?fNet/v24:null;
  let sv=null,sNet=null,scv=null;if(S&&S.length>=20){const SL=S.slice(-24);sv=sum(SL.map(q));sNet=sum(SL.map(k=>2*tb(k)-q(k)));scv=sv>0?sNet/sv:null}
  const spotSell=scv!=null&&scv<=-.02,spotBuy=scv!=null&&scv>=.02&&sNet>Math.max(0,fNet);
  let k=null;if(vr!=null){if(r24<=-.05&&vr>=3)k=spotSell?'bounce':'bounceW';else if(r24>=.05&&vr>=5)k=spotBuy?'hotS':'hot'}
  return{p,r24,r7,vr,v24,fNet,fcv,sv,sNet,scv,spotSell,spotBuy,k}}
/* 코인 하나 자동 판독: 바이낸스 선물·현물 1시간 봉, 미결제약정, 펀딩, 큰손·전체 롱숏 → 문장들 */
async function autoRead(base){const sym=await binFind(base);
  /* wait: 값을 못 받아서 못 한 판독. 풀리면(od-bin-up) 화면이 다시 불러요 */
  const wait=e=>({base,wait:1,none:e&&e.binBlock||binBlock()?'바이낸스가 요청을 잠시 막아서 판독을 못 했어요. 풀리면 알아서 다시 해요.':'바이낸스에 연결하지 못해서 판독을 못 했어요.'});
  if(sym==null)return wait();if(!sym)return{base,none:'바이낸스 선물에 없는 코인이라 자동 판독을 못 해요.'};
  const F='https://fapi.binance.com',ER=[],g=u=>fjson(u).catch(e=>{if(!e||e.status!==400)ER.push([u,e]);return null});
  const [K,S,OI,PR,TP,GA,CM,FH]=await Promise.all([g(`${F}/fapi/v1/klines?symbol=${sym}&interval=1h&limit=200`),g(`https://api.binance.com/api/v3/klines?symbol=${base}USDT&interval=1h&limit=30`),g(`${F}/futures/data/openInterestHist?symbol=${sym}&period=1h&limit=30`),g(`${F}/fapi/v1/premiumIndex?symbol=${sym}`),g(`${F}/futures/data/topLongShortPositionRatio?symbol=${sym}&period=4h&limit=8`),g(`${F}/futures/data/globalLongShortAccountRatio?symbol=${sym}&period=4h&limit=8`),circMap(true),FUND.hours()]);
  /* 현물 봉만 못 받아도 멈춤: 현물이 팔고 있는지에 따라 조합 이름이 달라져요 */const no=ER.find(x=>/klines/.test(x[0]));if(no)return wait(no[1]);
  const M=setupCalc(K,Array.isArray(S)?S:null);if(!M)return{base,none:'봉 데이터가 모자라서 판독을 못 해요 (상장한 지 얼마 안 됐을 수 있어요).'};
  const pc=(v,d=1)=>(v>=0?'+':'−')+Math.abs(v*100).toFixed(d)+'%',usd=v=>{const a=Math.abs(v),s=v<0?'−':'';return s+'$'+(a>=1e9?(a/1e9).toFixed(2)+'B':a>=1e6?(a/1e6).toFixed(1)+'M':a>=1e3?(a/1e3).toFixed(0)+'K':a.toFixed(0))};
  const X=[],add=(tone,h,x)=>X.push({tone,h,x});
  if(M.k){const s=SETUP[M.k],z=setupNow(M.k);add(z.weak?'warn':z.tone,`${z.weak?'연구 조합':'검증된 조합'}: ${s.n}`,`${z.weak?'성적이 약한 조합이라 참고만 해요. ':''}${s.d}. ${setupSt(M.k)}.`)}
  add('', '움직임',`24시간 ${pc(M.r24)}${M.r7!=null?`, 7일 ${pc(M.r7)}`:''} · 선물 거래대금 ${usd(M.v24)}${M.vr!=null?` (평소 하루의 ${M.vr>=10?M.vr.toFixed(0):M.vr.toFixed(1)}배)`:''}`);
  if(M.sv>0){const r=M.v24/M.sv;add(r>=8?'warn':'','선물 vs 현물',`선물 거래대금이 현물의 ${r>=10?r.toFixed(0):r.toFixed(1)}배${r>=8?': 레버리지가 끌고 가는 움직임이에요. 현물 매집이 받치는 흐름이 아니에요':r<=3?': 현물 비중이 높은 편이에요':''}`)}
  else add('','선물 vs 현물','바이낸스 현물에 없어서 현물 쪽은 못 봐요');
  let oi24=null,oiQ=null;if(Array.isArray(OI)&&OI.length>=25){const a=+OI.at(-1).sumOpenInterest,b=+OI.at(-25).sumOpenInterest;oiQ=a;if(b>0)oi24=a/b-1}
  if(M.fcv!=null&&oi24!=null){const cu=M.fcv>=.015,cd=M.fcv<=-.015,ou=oi24>=.03,od=oi24<=-.03;
    const t=cu&&ou?['up','시장가 매수 우위 + 미결제약정 증가: 새 롱이 들어오는 중']:cu&&od?['warn','시장가 매수 우위 + 미결제약정 감소: 새 매수보다 숏 정리(숏 커버) 쪽']:cd&&ou?['dn','시장가 매도 우위 + 미결제약정 증가: 새 숏이 들어오는 중']:cd&&od?['warn','시장가 매도 우위 + 미결제약정 감소: 새 매도보다 롱 정리 쪽']:['','뚜렷한 쏠림 없음'];
    add(t[0],'선물 포지션',`${t[1]} (선물 순매수 ${usd(M.fNet)} = 거래대금의 ${pc(M.fcv)}, 미결제약정 24시간 ${pc(oi24)})`)}
  if(M.fcv!=null){if(M.fcv>=.02&&M.r24<=0)add('dn','받아내는 쪽','시장가 매수가 우세한데 가격이 못 올라요. 누군가 지정가 매도로 받아내는 중일 수 있어요 (물량을 넘기는 모양)');
    else if(M.fcv<=-.02&&M.r24>=0)add('up','받아내는 쪽','시장가 매도가 우세한데 가격이 안 빠져요. 누군가 지정가 매수로 받아내는 중일 수 있어요 (물량을 모으는 모양)')}
  if(M.scv!=null)add(M.spotSell?'dn':M.scv>=.02?'up':'','현물 흐름',`현물 순매수 ${usd(M.sNet)} (현물 거래대금의 ${pc(M.scv)})${M.spotSell?': 현물에서 던지는 중':M.spotBuy?(M.r24>=.05?': 현물이 이끄는 매수. 급등 중일 때는 연구에서 오히려 꼭대기 신호였어요':': 현물이 이끄는 매수'):M.scv>=.02?': 현물 매수 우위':': 중립'}`);
  const fr=PR&&PR.lastFundingRate!=null?+PR.lastFundingRate:null;
  if(fr!=null){const h=FUND.of(FH,sym),a=Math.abs(FUND.day(fr,h)??fr*3),me=fr<0?'숏':'롱';
    add(a>=FUND.CROWD?'warn':'','펀딩비',`${FUND.txt(fr,h)}${a<FUND.CROWD?': 한쪽 쏠림 없음':`: ${me}이 붐벼요.${h&&a>=FUND.BIG?` ${me}을 들고 있으면 하루에 ${(a*100).toFixed(1)}%씩 내요.`:''} ${fr<0?'위로 튈(숏 스퀴즈)':'아래로 털릴(롱 청산)'} 위험이 있어요`}`)}
  const ch=A=>Array.isArray(A)&&A.length>=7?+A.at(-1).longShortRatio/+A.at(-7).longShortRatio-1:null,tch=ch(TP),gch=ch(GA);
  if(tch!=null&&gch!=null)add(tch>=.1&&gch<=0?'up':tch<=-.1&&gch>=0?'dn':'','큰손 vs 전체',`24시간 동안 큰손 롱숏 비율 ${pc(tch,0)}, 전체 계정 ${pc(gch,0)}${tch>=.1&&gch<=0?': 큰손만 롱 쪽으로':tch<=-.1&&gch>=0?': 큰손만 숏 쪽으로':''} (표본이 적어 참고만)`);
  const circ=CM&&CM[symBase(sym)];if(circ&&oiQ){const r=oiQ*symScale(sym)/circ;add(r>=.047?'warn':'','포지션 크기',`미결제약정이 유통량의 ${(r*100).toFixed(1)}%${r>=.047?': 큰 편이라 위아래 모두 크게 흔들리기 쉬워요':r<=.02?': 작은 편':''}`)}
  return{base,sym,M,lines:X,at:Date.now(),part:ER.length?1:0}}
/* 판독 문장 + 큰 언락. 언락 목록은 뒤늦게 올 수 있어서 그릴 때마다 붙여요 */
const readLines=R=>{const u=unlockBig(R.base,R.M?R.M.p/symScale(R.sym):0),n=listTxt(R.base),f=flowOf(R.base);return[...(R.lines||[]),...(n?[{tone:'warn',h:'상장',x:n}]:[]),...(f?[{tone:'warn',h:'거래소 입금',x:flowTxt(f)+'.'}]:[]),...(u?[{tone:'warn',h:'언락',x:unlockTxt(u)+'.'}]:[])]};
const readRow=l=>`<div class="od-rl ${l.tone}"><span>${esc(l.h)}</span><span>${esc(l.x)}</span></div>`;
function readHTML(R){if(!R)return'';if(R.none)return`<div class="od-read"><div class="od-rh"><b>자동 판독</b></div>${readLines(R).map(readRow).join('')}<p class="od-rn">${esc(R.none)}</p></div>`;
  return`<div class="od-read"><div class="od-rh"><b>자동 판독</b><span>바이낸스 선물·현물 최근 24시간 · ${new Date(R.at).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})}</span><a href="./cvd.html#${encodeURIComponent(R.base)}">금액별 CVD →</a></div>
  ${readLines(R).map(readRow).join('')}
  <p class="od-rn">데이터를 규칙으로 읽은 문장이에요. 매수·매도 권유가 아니고, 지정가 주문은 직접 보이지 않아 '~일 수 있어요'는 추정이에요.${R.M.k?' '+esc(setupAt())+'.':''}</p></div>`}
/* ---- 느린 화면: 지난 결과를 먼저 보여주고 새 결과가 오면 바꿈. 결과가 그려질 때마다 그 칸의 HTML을 이 기기에 저장(24시간) ---- */
const SNAP={'./liqmap.html':'#cards'};
function snapInit(here){const sel=SNAP[here],el=sel&&document.querySelector(sel);if(!el)return;const K='od-snap:'+here;let shown=null,note=null,tm=0;
  try{const c=JSON.parse(localStorage.getItem(K)||'null');if(c&&c.h&&Date.now()-c.t<24*36e5&&el.children.length<=1){el.innerHTML=c.h;shown=el.innerHTML;el.classList.add('od-old');window.__snap=1;
      note=document.createElement('p');note.className='od-oldn';note.textContent=`지난 결과(${new Date(c.t).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})})를 먼저 보여주는 중이에요. 새로 받는 대로 바뀌어요.`;(el.closest('.tbl')||el).before(note)}}catch(e){}
  const save=()=>{if(shown!=null||el.children.length<2)return;const g=document.getElementById('go');if(g&&g.disabled){tm=setTimeout(save,3000);return}const h=el.innerHTML;if(h.length<6e5)try{localStorage.setItem(K,JSON.stringify({t:Date.now(),h}))}catch(e){}};
  new MutationObserver(()=>{if(shown!=null&&el.innerHTML!==shown){shown=null;window.__snap=0;el.classList.remove('od-old');note&&note.remove()}clearTimeout(tm);tm=setTimeout(save,3000)}).observe(el,{childList:true})}
/* ---- 페이지별 업데이트 목록: 맨 아래 '데이터 출처' 위에 접이식으로. changes.json에서 p가 이 페이지인 것만 (홈은 위쪽 '최근 업데이트'가 따로 있어서 뺌) ---- */
async function pageUpd(here){if(here==='./'||here==='./changes.html'||document.getElementById('od-pupd'))return;const pg=here.replace('./','');
  try{const L=(await (await fetch('./changes.json?'+Math.floor(Date.now()/36e5),{cache:'no-cache'})).json()).filter(x=>x.p===pg);if(!L.length)return;
    const f=document.createElement('footer');f.id='od-pupd';f.className='od-src';
    f.innerHTML=`<details><summary>이 페이지 업데이트 내역 (${L.length})</summary><ul>${L.map(x=>`<li><span style="font-family:var(--mono)">${esc(x.d.slice(5).replace('-','.'))}</span> <b>${esc(x.k)}</b> ${esc(x.x)}</li>`).join('')}</ul><p><a href="./changes.html">사이트 전체 업데이트 내역 →</a></p></details>`;
    const at=document.getElementById('od-src')||document.querySelector('.od-bb');if(at)document.body.insertBefore(f,at);else document.body.appendChild(f)}catch(e){}}
const COINPG=/\/(view|coin|watch|cvd|plan)\.html$/;
/* 코인 화면끼리 같은 코인을 들고 다니기: 마지막으로 본 코인을 메뉴 링크에 붙임 */
function navCoin(base){if(!/^[A-Za-z0-9]{1,20}$/.test(base||''))return;base=base.toUpperCase();try{localStorage.setItem('od-coin',base)}catch(e){}
  document.querySelectorAll('nav.top .od-sub a,nav.top .od-dm a').forEach(a=>{const h=a.getAttribute('href').split('#')[0];if(COINPG.test(h)&&!a.hasAttribute('aria-current')&&!a.dataset.on)a.setAttribute('href',h+'#'+encodeURIComponent(base))})}
function buildNav(){const nav=document.querySelector('nav.top');if(!nav||nav.dataset.built)return;nav.dataset.built=1;
  const f=(location.pathname.split('/').pop()||'index.html').toLowerCase(),here=f==='index.html'?'./':'./'+f;
  const gi=NAV.findIndex(g=>g[1].some(p=>inNav(p,here))),cur=gi>=0&&NAV[gi][1].find(p=>inNav(p,here));let lc='';try{lc=localStorage.getItem('od-coin')||''}catch(e){}
  const nh=h=>lc&&COINPG.test(h)&&h!==here?h+'#'+encodeURIComponent(lc):h;
  nav.innerHTML=`<div class="band"><a class="brand" href="./" aria-label="홈으로"><em>Onchain</em>Desk</a>`+
    NAV.map((g,i)=>`<span class="od-dd"><a class="g" href="${g[1][0][0]}"${i===gi?' aria-current="true"':''} aria-haspopup="true">${g[0]}</a><span class="od-dm">${g[1].map(p=>`<a href="${nh(p[0])}"${p===cur?' data-on="1"':''}>${p[1]}</a>`).join('')}</span></span>`).join('')+
    `<a class="g od-ph" href="./alert.html"${here==='./alert.html'?' aria-current="page"':''} title="사이트를 꺼도 텔레그램으로 알림">📱 폰 알림</a><span class="od-tools" id="od-tools"></span></div>`+
    (gi>=0?`<div class="od-sub">${NAV[gi][1].map(p=>`<a href="${nh(p[0])}"${p===cur?` aria-current="${p[0]===here?'page':'true'}"`:''}>${p[1]}</a>`).join('')}</div>`:'')+
    (cur&&cur[2]?`<div class="od-sub od-tabs" aria-label="${cur[1]} 탭">${cur[2].map(t=>`<a href="${nh(t[0])}"${t[0]===here?' aria-current="page"':''}>${t[1]}</a>`).join('')}</div>`:'')+
    `<div class="od-mood" id="od-mood" aria-live="polite"></div>`;
  const bb=document.createElement('div');bb.className='od-bb';
  bb.innerHTML=NAV.map((g,i)=>`<a href="${g[1][0][0]}"${i===gi?' aria-current="true"':''}>${g[0]}</a>`).join('')+'<a href="#" data-srch>검색</a>';
  document.body.appendChild(bb);bb.querySelector('[data-srch]').onclick=e=>{e.preventDefault();openSearch()};
  buildSrc(here);secNotes(here);setTimeout(()=>secNotes(here),1500);folds();if(here==='./')homeUpd();pageUpd(here);snapInit(here);
  mood()}
/* ---- 폰: 긴 페이지를 제목별로 접기 ---- data-folds="h3"가 붙은 단락에서 그 제목마다 다음 제목 앞까지를 접어 둬요. PC에서는 아무것도 안 해요.
   제목 안의 .fs는 접혀 있을 때만 보이는 한 줄 결과예요. 주소(#)가 접힌 곳을 가리키면 펴서 보여 줘요 */
const isNarrow=()=>matchMedia('(max-width:700px)').matches;
function folds(){if(!isNarrow())return;let n=0;
  for(const box of document.querySelectorAll('[data-folds]')){const tag=box.dataset.folds,end=tag==='h3'?'h1,h2,h3,details':'h1,h2,details';
    for(const h of box.querySelectorAll(':scope>'+tag+':not(.nofold)')){const d=document.createElement('details'),s=document.createElement('summary');d.className='od-fold';h.classList.remove('ph-only');h.before(d);s.append(h);d.append(s);n++;
      for(let e=d.nextSibling,x;e&&!(e.nodeType===1&&e.matches(end));e=x){x=e.nextSibling;d.append(e)}}}
  if(!n)return;const go=()=>{let t=null;try{t=document.getElementById(decodeURIComponent(location.hash.slice(1)))}catch(e){}const d=t&&t.closest('.od-fold');if(d){d.open=true;t.scrollIntoView()}};go();addEventListener('hashchange',go)}
/* 폰: 내려 읽는 동안 위 메뉴(화면의 6분의 1)를 숨기고, 조금만 올려도 다시 보여 줘요. 모양은 theme.css */
{let y0=0;addEventListener('scroll',()=>{const el=document.querySelector('nav.top'),y=Math.max(0,scrollY);if(!el||innerWidth>700||Math.abs(y-y0)<6)return;el.classList.toggle('od-hid',y>y0&&y>el.offsetHeight);y0=y},{passive:true})}
/* ---- 단락 설명: 각 페이지의 소제목(h2) 아래에 "이 칸은 무엇을 보는 곳인지" 한 줄을 붙임.
   페이지 HTML은 그대로 두고 여기 표만 고치면 됨. 키는 소제목 앞부분(그 글자로 시작하면 맞음) ---- */
const SEC={
  './coin.html':{'CVD':'시장가로 산 돈과 판 돈의 차이를 쌓은 선이에요. 가격은 그대로인데 CVD만 오르면 누군가 조용히 사는 중일 수 있어요.',
    '거래소 유입':'거래소로 들어온 코인과 나간 코인이에요. 하루 순유입이 플러스든 마이너스든 그 뒤 가격과는 관계가 없었고, 평소의 10배 넘게 들어온 날 뒤에는 크게 흔들렸어요.',
    '언락':'앞으로 풀릴 물량과 날짜예요. 큰 언락 앞뒤로는 매도 압력이 생기기 쉬워요.',
    '주요 보유자':'코인을 가장 많이 든 지갑들이에요. 거래소·팀·고래 비중으로 물량이 얼마나 몰려 있는지 봐요.',
    '상위 지갑 분산':'큰 지갑이 여러 지갑으로 쪼개 옮기는 흔적을 찾아요. 매도 전 분산이나 세력 지갑 정리일 수 있어요.',
    '거래소 대량 출금':'거래소에서 새 개인 지갑으로 큰 물량이 빠져나갔는지, 그 지갑이 아직 들고 있는지 확인해요.'},
  './view.html':{'미결제약정':'선물 포지션이 쌓이는지(늘어남) 정리되는지(줄어듦) 봐요. 가격과 같이 봐야 뜻이 나와요.',
    '누적 CVD':'시장가 매수와 매도의 차이를 쌓은 선이에요. 가격과 반대로 가면 다이버전스예요.',
    '펀딩비':'롱·숏 중 어느 쪽이 더 붐비는지예요. 음수가 길면 숏이 많다는 뜻이에요.',
    '청산 추정 구간':'지금 가격 위아래로 어디에 청산이 몰려 있을지 추정한 곳이에요. 가격이 끌려가기 쉬운 자리예요.',
    '평단 나눠 보기':'최근 거래가 어느 가격대에서 얼마나 됐는지로 참가자들의 평단을 대략 나눠 봐요.'},
  './watch.html':{'호가 벽':'지금 호가창에 쌓인 큰 주문(벽)이에요. 지지·저항처럼 쓰이거나 미끼로 금방 빠지기도 해요.',
    '이상 징후 일지':'벽이 생기고 사라진 일, 큰 체결 같은 눈여겨볼 사건을 시간순으로 적어둬요.',
    '차트':'15분 봉 가격과 매물대를 겹쳐 봐요.','볼륨 프로파일':'최근 10일 어느 가격대에서 거래가 많았는지예요.',
    '시장 구조':'고점·저점이 높아지는지 낮아지는지로 지금 추세를 판단해요.'},
  './liq.html':{'분당 청산':'1분마다 롱·숏이 얼마나 강제로 정리됐는지예요. 막대가 튀면 급변동이 있었던 때예요.',
    '청산 피드':'방금 일어난 청산을 하나씩 보여줘요.','코인별 청산':'어느 코인에서 청산이 많이 났는지 순위예요.'},
  './liqmap.html':{'점화 경보':'청산이 연쇄로 터지기 쉬운 상태(가까운 청산 물량 + 빠른 움직임)를 알려줘요.'},
  './kimp.html':{'코인별 김프':'국내 거래소 가격이 해외보다 얼마나 비싼지(싼지)예요. 김프가 튀면 국내 수급이 몰린 거예요.'},
  './bt.html':{'충족 개수별':'급등 준비 조건이 몇 개 겹쳤을 때 그 뒤 성적이 어땠는지예요.',
    '조건별':'조건 하나하나가 있을 때와 없을 때 결과를 비교해 쓸모 있는 조건을 가려요.',
    '미결제약정 24시간':'포지션이 얼마나 빨리 쌓였는지에 따라 결과가 달라지는지 봐요.',
    'BTC 추세별':'비트코인이 오를 때와 내릴 때 신호 성적이 다른지 봐요.',
    '무효화 청산':'신호가 틀렸을 때 손절 자리를 어디에 두는 게 나았는지 봐요.',
    '세력 흔적 조합':'여러 흔적을 묶어서 롱·숏 어느 쪽으로 우위가 있는 조합을 찾아요.',
    '큰 움직임 예측':'방향은 몰라도 크게 움직일 가능성이 높은 조합을 찾아요.',
    '돌파 전략':'큰 움직임 조합이 뜬 뒤 먼저 깨지는 쪽으로 들어갔을 때 성적이에요.',
    '실전 기록':'이 기기에서 실제로 뜬 신호가 1·3·7일 뒤 어떻게 됐는지 기록이에요.',
    '최근 신호':'최근에 뜬 신호 목록이에요.'},
  './journal.html':{'누적 손익':'내 매매의 손익이 시간에 따라 어떻게 쌓였는지예요.',
    '신호대로 했을 때':'신호를 그대로 따랐을 때와 실제 내 결과를 비교해 실행 차이를 봐요.',
    '어디서 벌고 잃나':'코인·방향·시간대별로 어디서 수익과 손실이 났는지 나눠 봐요.'},
  './alert.html':{'1. 알림 조건':'어떤 일이 생기면 폰으로 알릴지 정해요.','2. 워커':'알림을 보내는 워커에 붙여 넣을 설정값이에요.',
    '3. 사이트와 워커':'사이트 설정(알림선·주간 리포트)을 워커와 맞춰요.','4. 처음 한 번':'워커를 처음 만드는 순서예요.'},
  './wallet.html':{'지갑 보유 토큰':'이 지갑이 지금 들고 있는 토큰과 가치예요. "흐름"을 누르면 그 토큰 잔고 변화를 가격과 겹쳐 봐요.'},
  './study.html':{'최근 3일':'연구 신호가 최근 3일 안에 뜬 코인들이에요. 지금 진행 중인 사례라 결과가 아직 안 끝났어요.'}};
/* ---- 홈(급등 준비) 위쪽 '최근 업데이트': changes.json 최신 4개. 전체는 업데이트 내역 페이지 ---- */
async function homeUpd(){const box=document.getElementById('od-upd');if(!box)return;try{const L=await (await fetch('./changes.json?'+Math.floor(Date.now()/36e5),{cache:'no-cache'})).json();const N=L.slice(0,4),nm=p=>pageName('./'+p);
  box.innerHTML=`<div class="od-uh"><b>최근 업데이트</b><a href="./changes.html">전체 보기</a></div>`+N.map(x=>`<div class="od-ui"><span class="od-ud">${x.d.slice(5).replace('-','.')}</span><span class="od-uk k-${x.k}">${x.k}</span><span class="od-ux">${String(x.x).replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}${x.p&&nm(x.p)?` <a href="./${x.p}">${nm(x.p)} →</a>`:''}</span></div>`).join('')}catch(e){box.remove()}}
function secNotes(here){const M=SEC[here];if(!M)return;
  document.querySelectorAll('main h2,section h2,.band h2').forEach(h=>{if(h.dataset.why)return;const t=h.textContent.trim(),k=Object.keys(M).find(k=>t.startsWith(k));if(!k)return;h.dataset.why=1;
    const p=document.createElement('p');p.className='od-why';p.textContent=M[k];
    /* 소제목이 버튼과 한 줄(flex)에 있으면 그 줄 아래에 */
    const par=h.parentElement,row=par&&par.children.length>1&&getComputedStyle(par).display.includes('flex');(row?par:h).after(p)})}
/* ---- 어디서나 코인 찾기: / 키 또는 폰 하단 '검색' → 한눈에 페이지 ---- */
let SRB=null;
function openSearch(){if(!SRB){const w=document.createElement('div');w.className='od-srch';w.innerHTML='<button type="button" aria-label="코인 검색"></button>';document.body.appendChild(w);SRB=w.querySelector('button');
    picker(SRB,b=>{location.href='./view.html#'+encodeURIComponent(b)},{searchLabel:'보기'})}
  SRB.click();setTimeout(()=>{const i=SRB.parentElement.querySelector('.odp input');i&&i.focus()},30)}
document.addEventListener('keydown',e=>{if(e.key!=='/'||e.ctrlKey||e.metaKey||e.altKey)return;const t=e.target;if(t.closest&&t.closest('input,textarea,select,[contenteditable]'))return;e.preventDefault();openSearch()});
/* 표 CSV 저장: 정해진 페이지의 표 위에 버튼. 지금 보이는 표 그대로(엑셀에서 한글 깨지지 않게 BOM) */
function tableCSV(tb,name){const rows=[...tb.querySelectorAll('tr')].filter(r=>r.offsetParent!==null||r.closest('thead'));
  const q=v=>{v=String(v).replace(/\s+/g,' ').trim();return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v};
  const cell=c=>{const k=c.cloneNode(true);k.querySelectorAll('.wdl,.kb,.pill,.od-ul,button.cn+a,.ph-only').forEach(x=>x.remove());k.querySelectorAll('.tag,br').forEach(x=>x.after(' · '));return k.textContent.replace(/( · )+$/,'')};
  const csv=rows.map(r=>[...r.children].map(c=>q(cell(c))).join(',')).join('\r\n');
  const d=new Date(),p=n=>String(n).padStart(2,'0');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'}));
  a.download=`${name}-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.csv`;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)}
const CSVP={'cand.html':['#log','후보기록'],'study.html':['.res','작업신호연구'],'kimp.html':['.tbl','김프'],'fav.html':['.tbl','관심코인'],'unlock.html':['.tbl','언락'],'bt.html':['#t-sl','실전기록']};
function csvButtons(){const pg=location.pathname.split('/').pop(),c=CSVP[pg];if(!c)return;const el=document.querySelector(c[0]);if(!el)return;const box=el.closest('.tbl')||el.closest('table')?.parentElement;if(!box||box.previousElementSibling?.classList?.contains('od-csv'))return;
  const w=document.createElement('div');w.className='od-csv';w.style.cssText='display:flex;justify-content:flex-end;margin:6px 0';w.innerHTML='<button type="button" class="ghost" style="min-height:30px;padding:0 10px;font-size:13px" title="지금 보이는 표를 CSV 파일로 저장">CSV 저장</button>';
  w.firstChild.onclick=()=>{const t=box.querySelector('table');if(t)tableCSV(t,c[1])};box.parentNode.insertBefore(w,box)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',csvButtons);else setTimeout(csvButtons,0);
/* PC 단축키: 숫자 = 페이지 이동, W = 관심 추가/해제, ? = 단축키 목록 */
const KEYS=[['1','./','홈'],['2','./cand.html','오늘의 후보'],['3','./os.html','과매도 반등'],['4','./coin.html','코인 분석'],['5','./view.html','한눈에'],['6','./watch.html','호가 감시'],['7','./kimp.html','김프'],['8','./gap.html','체인 갭'],['9','./liq.html','실시간 청산'],['0','./fav.html','★ 관심']];
function keyHelp(){let el=document.getElementById('od-keys');if(el){el.remove();return}el=document.createElement('div');el.id='od-keys';
  el.style.cssText='position:fixed;right:20px;bottom:20px;z-index:60;background:var(--bg);color:var(--ink);border:1px solid var(--ink);padding:14px 18px;font-size:14px;line-height:1.9;box-shadow:0 8px 30px rgba(0,0,0,.25)';
  el.innerHTML='<b>단축키</b><br>'+[['/','코인 검색'],...KEYS.map(k=>[k[0],k[2]]),['W','지금 코인 관심 추가/해제'],['?','이 창 열기/닫기'],['Esc','닫기']].map(([k,l])=>`<kbd style="font-family:var(--mono);border:1px solid var(--line);padding:0 6px;margin-right:8px;display:inline-block;min-width:22px;text-align:center">${k}</kbd>${l}`).join('<br>');
  el.onclick=()=>el.remove();document.body.appendChild(el)}
document.addEventListener('keydown',e=>{if(e.ctrlKey||e.metaKey||e.altKey)return;const t=e.target;if(t.closest&&t.closest('input,textarea,select,[contenteditable]'))return;if(document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'){document.getElementById('od-keys')?.remove();return}
  if(e.key==='?'){e.preventDefault();keyHelp();return}
  if(e.key==='w'||e.key==='W'){const b=document.querySelector('[data-fav]');if(b){e.preventDefault();b.click();b.scrollIntoView({block:'nearest'})}return}
  const k=KEYS.find(x=>x[0]===e.key);if(k){e.preventDefault();const h=/coin|view|watch|cvd/.test(k[1])&&location.hash.length>1?location.hash.replace(/!wd$/,''):'';location.href=k[1]+h}});
/* ---- 달러/원 환율 ---- 하루 한 번 바뀌는 값으로는 김프가 낮 동안 0.2%p쯤 어긋나요 (2026-12-24: 아침 값 1,338.2, 시장 1,335.4, CoinGecko 1,336.0).
   그래서 CoinGecko(비트코인의 원화 값 ÷ 달러 값)를 10분에 한 번 묻고, 못 받으면 여섯 시간까지는 지난 값을, 그것도 없으면 ExchangeRate-API(하루 한 번, 아침 9시쯤)를 써요.
   CoinGecko는 키 없이 1분에 대여섯 번만 받고 거절한 것도 셈에 넣어서, 실패해도 10분 뒤에 물어요. od-fx {v 환율, s 'cg'·'er', at 그 값의 시각, t 받은 때, q 마지막으로 CoinGecko에 물은 때}: 탭끼리 같이 써요 ---- */
let FXP=null;const fxNow=()=>FXP||(FXP=fxNow0().finally(()=>{FXP=null}));
async function fxNow0(){const now=Date.now(),c=LS.get('od-fx',null),old=c&&c.v>0?c:null,put=o=>{LS.set('od-fx',o);return o};if(old&&now-(old.q||0)<6e5)return old;
  /* 지난 값과 10% 넘게 다르면 잘못 온 값으로 보고 버려요 */
  try{const r=await tfetch('https://api.coingecko.com/api/v3/exchange_rates',{},8e3);if(r.ok){const d=(await r.json()).rates,v=+(d.krw.value/d.usd.value).toFixed(2);if(v>500&&v<5000&&!(old&&Math.abs(v/old.v-1)>.1))return put({v,s:'cg',at:now,t:now,q:now})}}catch(e){}
  if(old&&now-old.t<(old.s==='cg'?6:1)*36e5)return put({...old,q:now});
  try{const d=await fjson('https://open.er-api.com/v6/latest/USD');return put({v:d.rates.KRW,s:'er',at:d.time_last_update_unix*1e3,t:now,q:now})}catch(e){if(old)return old;throw e}}
/* ---- 시장 분위기 한 줄: BTC 추세, 상위 30 펀딩비(하루치 가운데 값), BTC 미결제약정, 김프 (2분 캐시) ---- */
function ema(a,n){const k=2/(n+1);let e=a[0];const o=[e];for(let i=1;i<a.length;i++){e=a[i]*k+e*(1-k);o.push(e)}return o}
async function moodData(){try{const c=JSON.parse(sessionStorage.getItem('od-mood')||'null');if(c&&Date.now()-c.t<120e3)return c}catch(e){}
  const [tk,kl,oi,up,fx]=await Promise.allSettled([j('https://api.bybit.com/v5/market/tickers?category=linear'),j('https://api.bybit.com/v5/market/kline?category=linear&symbol=BTCUSDT&interval=240&limit=60'),
    j('https://api.bybit.com/v5/market/open-interest?category=linear&symbol=BTCUSDT&intervalTime=1h&limit=25'),upbitAny(120e3).then(o=>{if(!o.m.BTC)throw new Error('no BTC');return [{trade_price:o.m.BTC[0]}]}),
    fxNow().then(r=>r.v)]);
  const m={t:Date.now()};
  if(tk.status==='fulfilled'){const L=tk.value.result.list.filter(x=>x.symbol.endsWith('USDT'));const b=L.find(x=>x.symbol==='BTCUSDT');if(b){m.p=+b.lastPrice;m.c=+b.price24hPcnt*100}
    const top=L.sort((a,b)=>b.turnover24h-a.turnover24h).slice(0,30);m.fd=FUND.mid(top.map(x=>FUND.day(+x.fundingRate,+x.fundingIntervalHour)));m.neg=top.filter(x=>+x.fundingRate<0).length}
  if(kl.status==='fulfilled'){const c=kl.value.result.list.map(a=>+a[4]).reverse(),e=ema(c,20),n=c.length-1;const r=e[n]>e[n-6];m.tr=c[n]>e[n]&&r?'up':c[n]<e[n]&&!r?'dn':'side'}
  if(oi.status==='fulfilled'){const l=oi.value.result.list;if(l.length>1)m.oi=(+l[0].openInterest/+l.at(-1).openInterest-1)*100}
  if(up.status==='fulfilled'&&fx.status==='fulfilled'&&m.p){m.kp=(up.value[0].trade_price/(m.p*fx.value)-1)*100}
  try{sessionStorage.setItem('od-mood',JSON.stringify(m))}catch(e){}return m}
async function mood(){const el=document.getElementById('od-mood');if(!el)return;try{const m=await moodData();
  const sg=v=>v==null||!isFinite(v)?'–':(v>0?'+':'')+v.toFixed(2)+'%';const cl=v=>v>0?'u':v<0?'d':'';
  const TR={up:['상승 추세','u'],dn:['하락 추세','d'],side:['방향 없음','']}[m.tr]||['–',''];
  el.innerHTML=`<span title="BTC 4시간 봉이 20EMA 위인지 아래인지와 그 기울기. 홈의 상승기·하락기는 30일 수익률 기준이라 다를 수 있어요"><i>BTC 4시간 봉</i><b class="${TR[1]}">${TR[0]}</b></span><span><i>BTC</i>${m.p?m.p.toLocaleString('en-US',{maximumFractionDigits:0}):'–'} <b class="${cl(m.c)}">${sg(m.c)}</b></span>`+
    `<span title="거래대금 상위 30개 무기한 선물의 펀딩비 가운데 값. 정산 주기가 1·4·8시간으로 달라서 하루치로 맞췄어요. 평소에는 하루 +0.03%예요"><i>펀딩 (하루)</i><b class="${m.fd>.0003001?'d':m.fd<0?'u':''}">${m.fd!=null?FUND.p(m.fd,3):'–'}</b>${m.neg!=null?` · 음수 ${m.neg}/30`:''}</span>`+
    `<span><i>BTC 미결제약정 24h</i><b>${sg(m.oi)}</b></span><span><i>김프</i><b>${sg(m.kp)}</b></span>`;
  window.OD_MOOD=m;window.dispatchEvent(new Event('od-mood'))}catch(e){el.textContent=''}}
setInterval(()=>{if(!document.hidden){sessionStorage.removeItem('od-mood');mood()}},120e3);
buildNav();
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',shell);else setTimeout(shell);

/* ---- 코인 선택 창: 버튼을 누르면 변동성 순 목록 + 검색 ---- */
const pcss=`.odp-wrap{position:relative;display:inline-block}
.odp-btn{background:transparent!important;border:0!important;padding:0!important;min-height:0!important;color:inherit!important;font:inherit!important;display:inline-flex;align-items:baseline;gap:10px;cursor:pointer;text-align:left}
.odp-btn:hover em{text-decoration:underline;text-decoration-thickness:1px;text-underline-offset:6px}
.odp-btn .car{font-size:.45em;color:var(--mute)}
.odp{position:absolute;z-index:20;top:calc(100% + 8px);left:0;width:min(420px,calc(100vw - 28px));background:var(--bg);border:1px solid var(--ink);box-shadow:0 10px 30px rgba(0,0,0,.2);padding:10px;font-family:var(--sans);font-size:14px;line-height:1.4;letter-spacing:0}
.odp input{width:100%;min-height:44px;font:inherit;font-size:16px;padding:0 12px;border:1px solid var(--line);color:var(--ink);background:transparent}
.odp .hd{display:flex;justify-content:space-between;font-size:12px;color:var(--mute);margin:8px 2px 4px}
.odp ul{list-style:none;margin:0;padding:0;max-height:min(420px,55vh);overflow:auto}
.odp li{display:grid;grid-template-columns:1fr auto auto auto;gap:12px;align-items:center;padding:8px 6px;border-top:1px solid var(--line);cursor:pointer;font-size:14px;font-style:normal}
.odp li b{font-weight:600}.odp li span{font-family:var(--mono);font-size:13px;white-space:nowrap;text-align:right}
.odp li .vb{color:var(--mute)}.odp li .u{color:var(--up)}.odp li .d{color:var(--dn)}
.odp li[aria-selected=true],.odp li:hover{background:color-mix(in srgb,var(--ink) 8%,transparent)}
.odp li.srch{grid-template-columns:1fr;color:var(--mute)}
.odp li{grid-template-columns:22px 1fr auto auto auto}.odp li.srch{grid-template-columns:1fr}
.odp li .st{background:transparent;border:0;color:var(--mute);font-size:16px;cursor:pointer;padding:0;min-height:0;line-height:1}.odp li .st.on{color:#c99400}
.odp li.sep{display:block;cursor:default;font-size:12px;color:var(--mute);padding:6px 6px 2px;border-top:0}.odp li.sep:hover{background:none}`;
let PKD=null,PKT=0;
async function pickData(){if(PKD&&Date.now()-PKT<60e3)return PKD;try{await loadTypes()}catch(e){}
  const r=await j('https://api.bybit.com/v5/market/tickers?category=linear');
  PKD=r.result.list.filter(x=>x.symbol.endsWith('USDT')&&kindOf(x.symbol)==='코인'&&+x.turnover24h>3e6).map(x=>{const b=x.symbol.replace(/USDT$/,'').replace(/^(1000000|10000|1000)|(1000000|10000|1000)$/g,'');const hi=+x.highPrice24h,lo=+x.lowPrice24h;
    return{b,p:+x.lastPrice,c:+x.price24hPcnt*100,rg:lo?(hi-lo)/lo*100:0}}).sort((a,b)=>b.rg-a.rg);PKT=Date.now();return PKD}
const pfx=n=>'$'+(n>=1000?n.toLocaleString('en-US',{maximumFractionDigits:0}):n>=1?n.toFixed(2):n.toPrecision(4));
function picker(btn,onPick,opt={}){
  if(!document.getElementById('odp-css')){const st=document.createElement('style');st.id='odp-css';st.textContent=pcss;document.head.appendChild(st)}
  const wrap=btn.parentElement;if(getComputedStyle(wrap).position==='static')wrap.style.position='relative';
  const pop=document.createElement('div');pop.className='odp';pop.hidden=true;
  pop.innerHTML=`<input placeholder="${esc(opt.placeholder||'코인 검색 (예: SOL, PEPE)')}" autocomplete="off" spellcheck="false" aria-label="코인 검색"><div class="hd"><span>변동성 순 · 24시간 고저폭</span><span data-r="st"></span></div><ul role="listbox"></ul>`;
  wrap.appendChild(pop);btn.setAttribute('aria-haspopup','listbox');btn.setAttribute('aria-expanded','false');
  const inp=pop.querySelector('input'),ul=pop.querySelector('ul'),st=pop.querySelector('[data-r=st]');let sel=0;
  let items=[];
  const render=()=>{const q=inp.value.trim().toUpperCase(),all=PKD||[],F=favs(),by=new Map(all.map(x=>[x.b,x]));
    let L=(q?all.filter(x=>x.b.includes(q)).sort((a,b)=>(b.b===q)-(a.b===q)||(b.b.startsWith(q))-(a.b.startsWith(q))||b.rg-a.rg):all).slice(0,40);
    let fv=[];if(!q&&F.length){fv=F.map(b=>by.get(b)||{b,p:null,c:null,rg:null});L=L.filter(x=>!F.includes(x.b))}
    items=[...fv,...L];sel=Math.min(sel,items.length);
    const row=(x,i)=>`<li role="option" data-s="${esc(x.b)}" aria-selected="${i===sel}"><button type="button" class="st ${F.includes(x.b)?'on':''}" data-star="${esc(x.b)}" aria-label="관심 코인">${F.includes(x.b)?'★':'☆'}</button><b style="display:inline-flex;align-items:center;gap:7px">${coinIcon(x.b,18)}${esc(x.b)}</b><span>${x.p!=null?pfx(x.p):''}</span><span class="${x.c>=0?'u':'d'}">${x.c!=null?(x.c>=0?'+':'')+x.c.toFixed(1)+'%':''}</span><span class="vb">${x.rg!=null?'폭 '+x.rg.toFixed(1)+'%':''}</span></li>`;
    ul.innerHTML=(fv.length?'<li class="sep">★ 관심 코인</li>':'')+fv.map((x,i)=>row(x,i)).join('')+(fv.length?'<li class="sep">변동성 순</li>':'')+L.map((x,i)=>row(x,i+fv.length)).join('')+
      (q?`<li class="srch" role="option" data-q="${esc(inp.value.trim())}" aria-selected="${sel===items.length}">"${esc(inp.value.trim())}" ${esc(opt.searchLabel||'그대로 열기')} ↵</li>`:'');
    st.textContent=all.length?`선물 ${all.length}개 중`:'불러오는 중…'};
  const opts=()=>[...ul.querySelectorAll('li[role=option]')];
  const open=()=>{pop.hidden=false;btn.setAttribute('aria-expanded','true');inp.value='';sel=0;render();inp.focus();pickData().then(render).catch(()=>{st.textContent='목록을 못 불러왔어요. 검색은 돼요.'})};
  const close=()=>{pop.hidden=true;btn.setAttribute('aria-expanded','false')};
  const go=li=>{if(!li)return;close();const s=li.dataset.s||li.dataset.q;if(s)onPick(s)};
  btn.addEventListener('click',()=>pop.hidden?open():close());
  inp.addEventListener('input',()=>{sel=0;render()});
  inp.addEventListener('keydown',e=>{const n=opts().length;
    if(e.key==='ArrowDown'){e.preventDefault();sel=Math.min(n-1,sel+1);render();opts()[sel]?.scrollIntoView({block:'nearest'})}
    else if(e.key==='ArrowUp'){e.preventDefault();sel=Math.max(0,sel-1);render();opts()[sel]?.scrollIntoView({block:'nearest'})}
    else if(e.key==='Enter'){e.preventDefault();if(opts()[sel])go(opts()[sel]);else if(inp.value.trim()){close();onPick(inp.value.trim())}}
    else if(e.key==='Escape'){close();btn.focus()}});
  ul.addEventListener('click',e=>{const s=e.target.closest('[data-star]');if(s){e.stopPropagation();toggleFav(s.dataset.star);render();return}const li=e.target.closest('li[role=option]');if(li)go(li)});
  document.addEventListener('pointerdown',e=>{if(!pop.hidden&&!wrap.contains(e.target))close()});
  return{open,close};
}

/* ---- 차트 창 ---- */
let lwcP=null;const loadLWC=()=>lwcP||(lwcP=new Promise((res,rej)=>{if(window.LightweightCharts)return res();const s=document.createElement('script');s.src=LWC;s.integrity=LWCH;s.crossOrigin='anonymous';s.onload=res;s.onerror=()=>{lwcP=null;rej(new Error('차트 라이브러리를 불러오지 못했어요'))};document.head.appendChild(s)}));
const css=`
.odc-back{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:50;display:flex;align-items:center;justify-content:center;padding:12px}
.odc{background:var(--bg);color:var(--ink);width:min(1100px,100%);max-height:96vh;overflow:auto;border:1px solid var(--ink);padding:14px 16px}
.odc-h{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:baseline;justify-content:space-between}
.odc-h h2{font-family:var(--serif);font-weight:400;font-size:34px;margin:0}
.odc-h .k{font-size:13px;color:var(--mute);margin-left:8px;font-family:var(--sans)}
.odc-tools{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:10px 0}
.odc-tools button{min-height:36px;padding:0 12px;font-size:14px;background:transparent;color:var(--ink);border:1px solid var(--line);cursor:pointer;font-family:var(--sans)}
.odc-tools button[aria-pressed=true]{background:var(--ink);color:var(--bg)}
.odc-tools a{font-size:14px;color:var(--ink);margin-left:8px}
.odc-x{min-height:40px;min-width:40px;background:transparent!important;color:var(--ink)!important;border:1px solid var(--line)!important;font-size:18px;cursor:pointer}
.odc-wrap{position:relative;width:100%;aspect-ratio:16/8;min-height:300px;max-height:68vh}
@media(max-width:600px){.odc-wrap{aspect-ratio:4/3.4}}
.odc-wrap>div{position:relative;z-index:1}
.odc-wrap canvas.vp{position:absolute;top:0;left:0;z-index:0;pointer-events:none}
.odc-info{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:14px;margin-top:8px;font-family:var(--sans);font-variant-numeric:tabular-nums}
.odc-info span{white-space:nowrap}.odc-info i{font-style:normal;color:var(--mute);font-family:var(--sans);margin-right:4px}
.odc-note{font-size:13px;color:var(--mute);margin:6px 0 0}
.odc-tools .sp{flex:1}
.odc-set{border:1px solid var(--line);padding:12px 14px;margin:0 0 10px;position:relative;font-family:var(--sans);font-size:14px}
.odc-set h3{font-family:var(--serif);font-weight:400;font-size:20px;margin:0 0 6px}
.odc-set .r{display:flex;align-items:center;gap:10px;min-height:44px;border-bottom:1px solid var(--line)}
.odc-set .r>b{font-weight:500;flex:1}
.odc-set .d{font-size:12px;color:var(--mute);margin:2px 0 6px}
.odc-set input[type=checkbox]{width:20px!important;height:20px!important;min-height:0!important;min-width:0!important;padding:0!important;margin:0;flex:none;accent-color:var(--ink)}
.odc-set .odc-sw{flex:none}
.odc-sw{width:40px;height:30px;border:1px solid var(--line);cursor:pointer;padding:0;background-image:linear-gradient(45deg,#8884 25%,transparent 25%,transparent 75%,#8884 75%),linear-gradient(45deg,#8884 25%,transparent 25%,transparent 75%,#8884 75%);background-size:10px 10px;background-position:0 0,5px 5px;position:relative}
.odc-sw i{position:absolute;inset:0}
.odc-set .pre{display:flex;flex-wrap:wrap;gap:6px;padding:10px 0}
.odc-set .pre button,.odc-set .ft button{min-height:36px;padding:0 12px;font-size:14px;background:transparent;color:var(--ink);border:1px solid var(--line);cursor:pointer;font-family:var(--sans)}
.odc-set .ft{display:flex;gap:6px;justify-content:flex-end;padding-top:10px}
.odc-set .ft .ok{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.odc-pop{position:absolute;z-index:5;background:var(--bg);border:1px solid var(--ink);padding:10px;width:248px;box-shadow:0 6px 24px rgba(0,0,0,.25)}
.odc-pop .g{display:grid;grid-template-columns:repeat(10,1fr);gap:3px}
.odc-pop .g button{aspect-ratio:1;border:1px solid var(--line);padding:0;cursor:pointer;min-height:0}
.odc-pop .g button[aria-pressed=true]{outline:2px solid var(--ink);outline-offset:1px}
.odc-pop .cu{display:flex;align-items:center;gap:8px;margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}
.odc-pop .cu label{width:28px;height:28px;border:1px dashed var(--mute);display:grid;place-items:center;cursor:pointer;color:var(--mute);position:relative}
.odc-pop .cu label input{position:absolute;opacity:0;inset:0;cursor:pointer}
.odc-pop .cu .now{width:28px;height:28px;border:1px solid var(--line)}
.odc-pop .cu input[type=text]{min-height:0;width:90px;font-family:var(--mono);font-size:13px;background:transparent;color:var(--ink);border:1px solid var(--line);padding:4px 6px}
.odc-pop .al{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:13px}
.odc-pop .al input{flex:1;accent-color:var(--ink)}.odc-pop .al b{font-family:var(--mono);font-weight:400;width:38px;text-align:right}
`;
let styled=false;function style(){if(styled)return;styled=true;const s=document.createElement('style');s.textContent=css;document.head.appendChild(s)}
const TFS=[['5','5분'],['15','15분'],['60','1시간'],['240','4시간'],['D','1일']];
const cvar=n=>{const e=document.createElement('span');e.style.color=`var(${n})`;e.style.display='none';document.body.appendChild(e);const c=getComputedStyle(e).color||'rgb(128,128,128)';e.remove();return c};
const alpha=(c,a)=>{const m=c.match(/[\d.]+/g);return m?`rgba(${m[0]},${m[1]},${m[2]},${a})`:c};

function volumeProfile(K,nb=48){
  const H=Math.max(...K.map(k=>k.high)),L=Math.min(...K.map(k=>k.low));const st=(H-L)/nb||1;const bins=new Float64Array(nb);
  for(const k of K){const a=Math.max(0,Math.floor((k.low-L)/st)),b=Math.min(nb-1,Math.floor((k.high-L)/st));const per=k.q/(b-a+1);for(let i=a;i<=b;i++)bins[i]+=per}
  const tot=bins.reduce((s,v)=>s+v,0);let poc=0;for(let i=1;i<nb;i++)if(bins[i]>bins[poc])poc=i;
  let lo=poc,hi=poc,acc=bins[poc];while(acc<tot*.7&&(lo>0||hi<nb-1)){const d=lo>0?bins[lo-1]:-1,u=hi<nb-1?bins[hi+1]:-1;if(u>=d){hi++;acc+=bins[hi]}else{lo--;acc+=bins[lo]}}
  const avg=tot/nb;
  return{bins:[...bins],L,st,nb,poc,lo,hi,POC:L+(poc+.5)*st,VAH:L+(hi+1)*st,VAL:L+lo*st,lvn:[...bins].map((v,i)=>v<avg*.35?i:-1).filter(i=>i>=0)};
}


/* ---- 캔들 색 설정 (모든 차트 공통, 기기마다 저장) ---- */
const isDark=()=>{const m=cvar('--bg').match(/[\d.]+/g);return m?(+m[0]+ +m[1]+ +m[2])/3<128:false};
const hexOf=c=>{const m=c.match(/[\d.]+/g);return m?'#'+m.slice(0,3).map(x=>(+x).toString(16).padStart(2,'0')).join('').toUpperCase():'#808080'};
/* 기본: 오른 봉 초록, 내린 봉 회색, 거래량이 앞 20봉 평균의 2.5배를 넘은 봉은 진하게 (theme.css --cu·--cd·--cub·--cdb). def는 저장하지 않고 색으로 알아봐요.
   예전 기본(파랑·회색)이 저장돼 있으면 새 기본으로 보고, 새 설정 창에서 직접 고른 것(c)은 그대로 둬요 */
const OLDDEF=['#5B9CF6/#D1D4DC','#5B9CF6/#5C5F66'],NEWDEF=['#129A86/#A09B95','#26A69A/#6F7686'];
const isDef=s=>['body','border','wick'].every(k=>{const x=s[k],p=x.up[0]+'/'+x.dn[0];return x.on&&x.up[1]===1&&x.dn[1]===1&&(NEWDEF.includes(p)||!s.c&&OLDDEF.includes(p))});
const defCol=()=>{const u=[hexOf(cvar('--cu')),1],d=[hexOf(cvar('--cd')),1];return{v:4,prev:false,body:{on:true,up:[...u],dn:[...d]},border:{on:true,up:[...u],dn:[...d]},wick:{on:true,up:[...u],dn:[...d]}}};
const PRESETS=[['기본(초록·회색)',null],['파랑·회색',['#5B9CF6','#5C5F66']],['초록·빨강 채움',['GREENRED']],['민트·화이트',['#81D8D0','#FFFFFF']],['초록·빨강',['#26A69A','#EF5350']],['빨강·파랑',['#E8384F','#2F6BFF']],['흑백',['#9E9E9E','#424242']]];
const getCol=()=>{try{const s=JSON.parse(localStorage.getItem('odc-col'));if(s&&s.body&&s.v===4)return isDef(s)?{...defCol(),prev:!!s.prev}:s}catch(e){}return defCol()};
const setCol=s=>{s.v=4;localStorage.setItem('odc-col',JSON.stringify(s));window.dispatchEvent(new Event('odc-col'))};
const rgba=([hx,a])=>{const n=parseInt(hx.slice(1),16);return`rgba(${n>>16&255},${n>>8&255},${n&255},${a})`};
const PAL=(()=>{const g=['#FFFFFF','#EBEBEB','#D6D6D6','#BDBDBD','#9E9E9E','#808080','#616161','#424242','#262626','#000000'];
  const hues=[[354,82],[33,100],[52,95],[122,39],[174,100],[187,100],[221,100],[262,52],[291,64],[340,82]];
  const lv=[56,88,80,70,62,50,40,30];
  const hsl=(h,s,l)=>{s/=100;l/=100;const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l),f=n=>l-a*Math.max(-1,Math.min(k(n)-3,Math.min(9-k(n),1)));return'#'+[f(0),f(8),f(4)].map(x=>Math.round(x*255).toString(16).padStart(2,'0')).join('').toUpperCase()};
  return[g,...lv.map(l=>hues.map(([hh,s])=>hsl(hh,s,l)))].flat()})();
function colorPop(anchor,box,val,onChange){
  box.querySelector('.odc-pop')?.remove();
  const p=document.createElement('div');p.className='odc-pop';
  const draw=()=>{p.innerHTML=`<div class="g">${PAL.map(c=>`<button type="button" data-c="${c}" style="background:${c}" aria-label="${c}" aria-pressed="${c===val[0]}"></button>`).join('')}</div>
    <div class="cu"><label title="직접 고르기">+<input type="color" value="${val[0].toLowerCase()}"></label><span class="now" style="background:${rgba(val)}"></span><input type="text" value="${val[0]}" maxlength="7" spellcheck="false" aria-label="색 코드"></div>
    <div class="al"><span>진하기</span><input type="range" min="0" max="100" value="${Math.round(val[1]*100)}" aria-label="진하기"><b>${Math.round(val[1]*100)}%</b></div>`};
  draw();
  const set=(v,redraw=true)=>{val=v;onChange(v);if(redraw)draw();else{p.querySelector('.now').style.background=rgba(v);p.querySelector('.al b').textContent=Math.round(v[1]*100)+'%'}};
  p.addEventListener('click',e=>{const b=e.target.closest('button[data-c]');if(b)set([b.dataset.c,val[1]])});
  p.addEventListener('input',e=>{const t=e.target;
    if(t.type==='range')set([val[0],t.value/100],false);
    else if(t.type==='color')set([t.value.toUpperCase(),val[1]],false),p.querySelector('input[type=text]').value=t.value.toUpperCase(),p.querySelector('.now').style.background=rgba(val);
    else if(t.type==='text'&&/^#[0-9a-f]{6}$/i.test(t.value))set([t.value.toUpperCase(),val[1]],false)});
  box.appendChild(p);
  const r=anchor.getBoundingClientRect(),br=box.getBoundingClientRect();
  p.style.top=(r.bottom-br.top+6)+'px';p.style.left=Math.max(0,Math.min(r.right-br.left-248,br.width-250))+'px';
  const off=e=>{if(!p.contains(e.target)&&e.target!==anchor&&!anchor.contains(e.target)){p.remove();document.removeEventListener('pointerdown',off,true)}};
  setTimeout(()=>document.addEventListener('pointerdown',off,true));
}
function colorPanel(box){
  const orig=JSON.stringify(getCol());let s=JSON.parse(orig);
  const rows=[['body','몸통'],['border','테두리'],['wick','심지']];
  const sw=(k,d)=>`<button type="button" class="odc-sw" data-k="${k}" data-d="${d}" aria-label="${d==='up'?'상승':'하락'} 색"><i style="background:${rgba(s[k][d])}"></i></button>`;
  const draw=()=>{box.innerHTML=`<h3>캔들 색</h3>
    <div class="r"><b>이전 종가 기준 색</b><input type="checkbox" data-prev ${s.prev?'checked':''}></div>
    <p class="d">켜면 봉 색을 그 봉 시가가 아니라 바로 앞 봉 종가와 비교해서 정해요. 앞 봉 종가보다 높게 끝나면 상승 색이에요.</p>
    ${rows.map(([k,l])=>`<div class="r"><b>${l} · 상승 · 하락</b><input type="checkbox" data-on="${k}" ${s[k].on?'checked':''} aria-label="${l} 보이기">${sw(k,'up')}${sw(k,'dn')}</div>`).join('')}
    <div class="pre"><b style="font-weight:500;align-self:center;margin-right:6px">색 바로 고르기</b>${PRESETS.map(([n],i)=>`<button type="button" data-p="${i}">${n}</button>`).join('')}</div>
    <div class="ft"><button type="button" data-a="cancel">취소</button><button type="button" class="ok" data-a="ok">확인</button></div>`};
  const live=()=>{s.v=4;s.c=1;localStorage.setItem('odc-col',JSON.stringify(s));window.dispatchEvent(new Event('odc-col'))};
  draw();box.hidden=false;
  box.onchange=e=>{const t=e.target;if(t.dataset.prev!=null)s.prev=t.checked;else if(t.dataset.on)s[t.dataset.on].on=t.checked;live()};
  box.onclick=e=>{const b=e.target.closest('button');if(!b)return;
    if(b.classList.contains('odc-sw')){const {k,d}=b.dataset;colorPop(b,box,s[k][d],v=>{s[k][d]=v;b.querySelector('i').style.background=rgba(v);live()});return}
    if(b.dataset.p!=null){const p=PRESETS[+b.dataset.p][1];if(!p){const d=defCol();d.prev=s.prev;s=d}else if(p[0]==='GREENRED'){const u=hexOf(cvar('--up')),d=hexOf(cvar('--dn'));for(const[k]of rows){s[k].on=true;s[k].up=[u,1];s[k].dn=[d,1]}}else for(const[k]of rows){s[k].on=true;s[k].up=[p[0],1];s[k].dn=[p[1],1]}draw();live();return}
    if(b.dataset.a==='cancel'){localStorage.setItem('odc-col',orig);window.dispatchEvent(new Event('odc-col'));box.hidden=true;box.innerHTML=''}
    if(b.dataset.a==='ok'){setCol(s);box.hidden=true;box.innerHTML=''}};
}

/* mount a chart into an element. returns {setSymbol, destroy} */
async function mountChart(host,base,opt={}){
  style();await loadLWC();
  host.innerHTML=`<div class="odc-tools" data-r="tools"></div><div class="odc-set" data-r="set" hidden></div><div class="odc-wrap" data-r="wrap"><canvas class="vp" data-r="vp"></canvas></div><div class="odc-info" data-r="info"></div><p class="odc-note"><span data-r="src">Binance 무기한 선물 캔들</span> · 오른쪽 막대는 화면에 보이는 구간의 볼륨 프로파일 (진한 선 POC, 점선 VAH·VAL, 옅은 칸은 매물 공백 LVN). 차트를 움직이면 다시 계산돼요. 가격표의 %는 지금 가격에서 그 선까지예요. 거래량이 앞 20봉 평균의 2.5배를 넘은 봉은 진한 색이에요.<span data-r="rg" hidden> 맨 아래 띠는 BTC 30일 장세예요 (<span style="color:var(--ok)">■</span> 상승기 <span style="color:var(--cd)">■</span> 횡보기 <span style="color:var(--bad)">■</span> 하락기).</span></p>`;
  const $=r=>host.querySelector(`[data-r="${r}"]`);const wrap=$('wrap'),cv=$('vp');
  let tf=opt.tf||localStorage.getItem('odc-tf')||'60',sym=null,K=[],vp=null,lines=[],dec=-1,AL=[],alines=[];
  let ink=cvar('--ink'),mute=cvar('--mute'),line=cvar('--line');
  const chart=LightweightCharts.createChart(wrap,{autoSize:true,layout:{background:{type:'solid',color:'transparent'},textColor:mute,fontFamily:'JetBrains Mono, monospace',fontSize:11},
    grid:{vertLines:{visible:false},horzLines:{visible:false}},rightPriceScale:{borderColor:line,scaleMargins:{top:.08,bottom:.22}},timeScale:{borderColor:line,timeVisible:true,secondsVisible:false},crosshair:{mode:0},
    localization:CHART_LOC,...CHART_NAV});chartNav(chart,wrap);
  const cs=chart.addCandlestickSeries({});
  let COL=getCol();
  const applyCol=()=>{COL=getCol();const T='rgba(0,0,0,0)',c=COL;
    cs.applyOptions({upColor:c.body.on?rgba(c.body.up):T,downColor:c.body.on?rgba(c.body.dn):T,borderVisible:c.border.on,borderUpColor:rgba(c.border.up),borderDownColor:rgba(c.border.dn),wickVisible:c.wick.on,wickUpColor:rgba(c.wick.up),wickDownColor:rgba(c.wick.dn)})};
  applyCol();
  const vs=chart.addHistogramSeries({priceScaleId:'v',priceFormat:{type:'volume'},color:mute});
  chart.priceScale('v').applyOptions({scaleMargins:{top:.82,bottom:.035}});
  wrap.insertBefore(cv,wrap.firstChild);
  const tools=$('tools');
  const renderTools=()=>{tools.innerHTML=TFS.map(([v,l])=>`<button type="button" data-tf="${v}" aria-pressed="${v===tf}">${l}</button>`).join('')+'<span class="sp"></span><button type="button" data-set>차트 설정</button>'+(opt.links!==false?`<a href="./watch.html#${encodeURIComponent(base)}">호가 감시 →</a><a href="./coin.html#${encodeURIComponent(base)}">코인 분석 →</a>${csu?`<a href="${esc(csu)}" target="od-chart" title="${CHARTTIP}">차트 사이트 →</a>`:''}`:'')};
  let csu='';renderTools();if(opt.links!==false)chartFor(base).then(u=>{if(u){csu=u;renderTools()}}).catch(()=>{});
  tools.addEventListener('click',e=>{if(e.target.closest('button[data-set]')){const sb=$('set');if(sb.hidden)colorPanel(sb);else{sb.querySelector('[data-a=cancel]')?.click()}return}const b=e.target.closest('button[data-tf]');if(!b)return;tf=b.dataset.tf;localStorage.setItem('odc-tf',tf);renderTools();load().catch(fail)});
  function drawVP(){
    const W=wrap.clientWidth,H=wrap.clientHeight;const dpr=window.devicePixelRatio||1;cv.width=W*dpr;cv.height=H*dpr;cv.style.width=W+'px';cv.style.height=H+'px';
    const g=cv.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,W,H);
    const r=chart.timeScale().getVisibleLogicalRange();if(!r||!K.length)return;
    const vis=K.slice(Math.max(0,Math.floor(r.from)),Math.min(K.length,Math.ceil(r.to)+1));if(vis.length<5)return;
    vp=volumeProfile(vis);
    const psw=chart.priceScale('right').width(),maxW=(W-psw)*.18,x1=W-psw-2,mx=Math.max(...vp.bins);
    for(let i=0;i<vp.nb;i++){const yA=cs.priceToCoordinate(vp.L+i*vp.st),yB=cs.priceToCoordinate(vp.L+(i+1)*vp.st);if(yA==null||yB==null)continue;
      const h=Math.max(1,Math.abs(yA-yB)-1),w=vp.bins[i]/mx*maxW;const inVA=i>=vp.lo&&i<=vp.hi;
      g.globalAlpha=i===vp.poc?.5:inVA?.26:.12;g.fillStyle=i===vp.poc?ink:mute;g.fillRect(x1-w,Math.min(yA,yB),w,h)}
    g.globalAlpha=1;
    /* 맨 아래 띠: 그 봉 때의 BTC 장세. 바뀐 곳에는 세로 점선 */
    if(RG){const ts=chart.timeScale(),yB=H-ts.height(),xs=i=>ts.logicalToCoordinate(i),hw=(ts.options().barSpacing||6)/2,CL={u:cvar('--ok'),f:cvar('--cd'),d:cvar('--bad')};
      let a=Math.max(0,Math.floor(r.from));const z=Math.min(K.length-1,Math.ceil(r.to));g.save();g.beginPath();g.rect(0,0,W-psw,yB);g.clip();
      while(a<=z){let b=a;const k=RG[a];while(b<z&&RG[b+1]===k)b++;const x=xs(a)-hw,e=xs(b)+hw;
        if(k){g.fillStyle=CL[k];g.fillRect(x,yB-7,e-x,6)}
        if(b<z&&k&&RG[b+1]){g.strokeStyle=mute;g.globalAlpha=.5;g.setLineDash([3,4]);g.beginPath();g.moveTo(e,0);g.lineTo(e,yB-8);g.stroke();g.globalAlpha=1}
        a=b+1}
      g.restore()}
    const last=K.at(-1).close,far=p=>{const v=(p/last-1)*100;return(v>=0?' +':' −')+Math.abs(v).toFixed(1)+'%'};
    for(const l of lines)cs.removePriceLine(l);lines=[
      cs.createPriceLine({price:vp.POC,color:alpha(ink,.45),lineWidth:1,lineStyle:0,axisLabelVisible:true,title:'POC'+far(vp.POC)}),
      cs.createPriceLine({price:vp.VAH,color:alpha(mute,.4),lineWidth:1,lineStyle:2,axisLabelVisible:true,title:'VAH'+far(vp.VAH)}),
      cs.createPriceLine({price:vp.VAL,color:alpha(mute,.4),lineWidth:1,lineStyle:2,axisLabelVisible:true,title:'VAL'+far(vp.VAL)})];
    const ib=Math.floor((last-vp.L)/vp.st),inL=vp.lvn.includes(ib);
    const f=n=>n>=1000?n.toLocaleString('en-US',{maximumFractionDigits:2}):n>=1?(+n.toFixed(4)).toString():n.toPrecision(4);
    $('info').innerHTML=`<span><i>현재가</i>${f(last)}</span><span><i>POC</i>${f(vp.POC)}</span><span><i>VAH</i>${f(vp.VAH)}</span><span><i>VAL</i>${f(vp.VAL)}</span><span><i>위치 (보이는 구간)</i>${last>vp.VAH?'가치 영역 위':last<vp.VAL?'가치 영역 아래':'가치 영역 안'}${inL?' · 매물 공백(LVN) 안':''}</span>`;
  }
  /* 봉마다 BTC 장세(g). 장세를 못 받으면 띠만 안 그려요 */
  let RG=null;const setRG=async()=>{try{const D=await regimeHist(),k=K;if(!D||!k.length)return;const day=tf==='D';RG=k.map(x=>D.get(Math.floor((x.time-(day?0:CHART_TZ))/86400)*86400)||'');const e=$('rg');if(e)e.hidden=!RG.some(Boolean);sched()}catch(e){}};
  let raf=0;const sched=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(drawVP)};
  chart.timeScale().subscribeVisibleLogicalRangeChange(sched);
  const ro=new ResizeObserver(sched);ro.observe(wrap);
  let mq;const watchDpr=()=>{mq=matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);mq.addEventListener('change',()=>{sched();watchDpr()},{once:true})};watchDpr();
  function paint(){if(!K.length)return;const c=COL,df=isDef(c),UB=[hexOf(cvar('--cub')),1],DB=[hexOf(cvar('--cdb')),1];
    /* 앞 20봉 평균 거래대금의 2.5배를 넘은 봉 */const big=K.map((k,i)=>{if(i<20)return false;let s=0;for(let n=i-20;n<i;n++)s+=K[n].q;return k.q>s/20*2.5});
    const isUp=(k,i)=>c.prev&&i>0?k.close>=K[i-1].close:k.close>=k.open;
    cs.setData(K.map((k,i)=>{const o={time:k.time,open:k.open,high:k.high,low:k.low,close:k.close};
      if(c.prev){const u=isUp(k,i)?'up':'dn';o.color=c.body.on?rgba(c.body[u]):'rgba(0,0,0,0)';o.borderColor=rgba(c.border[u]);o.wickColor=rgba(c.wick[u])}
      /* 색을 따로 고른 사람은 그 색 그대로, 거래량 막대만 진하게 */if(df&&big[i])o.color=o.borderColor=o.wickColor=rgba(isUp(k,i)?UB:DB);return o}));
    vs.setData(K.map((k,i)=>{const u=isUp(k,i)?'up':'dn';return{time:k.time,value:k.q,color:df&&big[i]?rgba([(u==='up'?UB:DB)[0],.85]):rgba([c.border[u][0],big[i]?.9:.4])}}));
  }
  const onCol=()=>{applyCol();paint()};window.addEventListener('odc-col',onCol);
  const onTheme=()=>{ink=cvar('--ink');mute=cvar('--mute');line=cvar('--line');const m=mute,l=line;chart.applyOptions({layout:{textColor:m},rightPriceScale:{borderColor:l},timeScale:{borderColor:l}});onCol();sched()};window.addEventListener('od-theme',onTheme);
  /* 캔들은 Binance 무기한 선물이 먼저, 없는 코인만 Bybit. 바이낸스가 막히거나 연결이 안 되면 그동안만 Bybit로 보여주고(alt에 이유) 되는 대로 돌아가요 */
  let src='bybit',alt='',got='',gotAt=0,seq=0;const BTF={'5':'5m','15':'15m','60':'1h','240':'4h','D':'1d'};
  async function resolve(no=''){const bs=await binFind(base),why=no||(binBlock()?'blk':bs==null?'net':'');
    if(bs&&!why){src='binance';alt='';return bs}src='bybit';alt=bs===''?'':why;
    for(const s of [base+'USDT','1000'+base+'USDT','10000'+base+'USDT','1000000'+base+'USDT',base+'1000USDT']){try{const r=await j(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${s}&interval=60&limit=1`);if(r.result?.list?.length)return s}catch(e){}}return null}
  /* [시각, 시가, 고가, 저가, 종가, 거래대금] (거래소가 준 글자 그대로) */
  const pull=async()=>src==='binance'?(await j(`https://fapi.binance.com/fapi/v1/klines?symbol=${sym}&interval=${BTF[tf]||'1h'}&limit=1000`)).map(a=>[+a[0],a[1],a[2],a[3],a[4],a[7]])
    :(await j(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${sym}&interval=${tf}&limit=1000`)).result.list.map(a=>[+a[0],a[1],a[2],a[3],a[4],a[6]]).sort((a,b)=>a[0]-b[0]);
  const label=old=>{const e=$('src');if(e)e.textContent=(src==='binance'?'Binance':'Bybit')+` 무기한 선물 캔들 (${sym})`+(old?` · ${old==='blk'?'바이낸스가 요청을 잠시 막아서':'바이낸스에 연결이 안 돼서'} ${new Date(gotAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})} 값이에요`:alt==='blk'?' · 바이낸스가 요청을 막은 동안만 대신 보여줘요':alt==='net'?' · 바이낸스에 연결이 안 돼서 대신 보여줘요':'')};
  async function load(){const n=++seq,late=()=>n!==seq;
    if(got!==src+sym+tf)$('info').textContent='불러오는 중…';
    if(!sym||alt&&!binBlock()){const s=await resolve();if(late())return;sym=s}if(!sym){$('info').textContent=alt?'바이낸스가 막혀 있고 Bybit에도 없는 코인이라 차트를 못 그려요. 풀리면 다시 받아요.':`Binance·Bybit 무기한 선물에 ${base}가 없어요.`;return}
    let R;try{R=await pull()}catch(e){if(late())return;const no=e&&e.binBlock?'blk':'net';if(src!=='binance')throw e;
      /* 같은 간격의 캔들이 이미 있으면 그대로 두고 언제 값인지 적음 */if(K.length&&got===src+sym+tf){label(no);sched();return}
      const s=await resolve(no);if(late())return;sym=s;if(!s)throw e;R=await pull()}
    if(late())return;
    /* 가격 소수 자리: 글자 끝의 0을 뺀 자리 수. 기본값(2자리)이면 싼 코인이 0.00으로 보여요 */
    let d=0;for(const a of R.slice(-300))for(let i=1;i<5;i++){const m=/\.(\d*?)0*$/.exec(String(a[i]));if(m&&m[1].length>d)d=m[1].length}if(d!==dec){dec=d;cs.applyOptions({priceFormat:{type:'price',precision:d,minMove:10**-d}})}
    const day=tf==='D',same=got===src+sym+tf;K=R.map(a=>({time:chartT(Math.floor(a[0]/1000),day),open:+a[1],high:+a[2],low:+a[3],close:+a[4],q:+a[5]}));got=src+sym+tf;gotAt=Date.now();if(!same)RG=null;label();paint();drawAl();setRG();
    /* 새로 받을 때마다 보던 자리와 확대가 풀리지 않게, 코인·간격이 바뀔 때만 맞춤 */const N=K.length;if(!same){chart.applyOptions({timeScale:{timeVisible:!day}});chart.timeScale().setVisibleLogicalRange({from:Math.max(0,N-200),to:N+3})}sched();
  }
  const fail=e=>{if(got!==src+sym+tf)$('info').textContent='차트를 불러오지 못했어요: '+e.message};
  await load().catch(fail);const onUp=()=>load().catch(fail);window.addEventListener('od-bin-up',onUp);
  const timer=setInterval(()=>{if(!document.hidden)load().catch(fail)},60e3);
  /* 알림선 표시 + 차트 클릭 가격 전달 */
  const setAlerts=list=>{AL=list||[];drawAl()};
  function drawAl(){for(const l of alines)cs.removePriceLine(l);const q=K.length?K.at(-1).close:0;alines=AL.map(a=>cs.createPriceLine({price:a.price,color:alpha(ink,.8),lineWidth:1,lineStyle:1,axisLabelVisible:true,title:'🔔 '+(a.dir==='above'?'↑':'↓')+(q?` ${a.price>=q?'+':'−'}${Math.abs((a.price/q-1)*100).toFixed(1)}%`:'')}))}
  if(opt.onClick)chart.subscribeClick(pr=>{if(!pr.point)return;const v=cs.coordinateToPrice(pr.point.y);if(v!=null&&isFinite(v))opt.onClick(v)});
  return{setAlerts,destroy(){window.removeEventListener('od-bin-up',onUp);window.removeEventListener('odc-col',onCol);window.removeEventListener('od-theme',onTheme);clearInterval(timer);ro.disconnect();chart.remove()},reload:load};
}

async function openChart(base,meta={}){
  style();
  const back=document.createElement('div');back.className='odc-back';
  back.innerHTML=`<div class="odc" role="dialog" aria-modal="true" aria-label="${esc(base)} 차트"><div class="odc-h"><h2><em>${esc(base)}</em>${meta.kind?`<span class="k">${esc(meta.kind)}</span>`:''}</h2><button class="odc-x" aria-label="닫기">✕</button></div><div data-r="body"></div></div>`;
  document.body.appendChild(back);document.body.style.overflow='hidden';
  let inst=null;
  const close=()=>{inst&&inst.destroy();back.remove();document.body.style.overflow='';document.removeEventListener('keydown',onKey)};
  const onKey=e=>{if(e.key==='Escape')close()};document.addEventListener('keydown',onKey);
  back.addEventListener('click',e=>{if(e.target===back||e.target.closest('.odc-x'))close()});
  back.querySelector('.odc-x').focus();
  try{inst=await mountChart(back.querySelector('[data-r="body"]'),base)}catch(e){back.querySelector('[data-r="body"]').innerHTML=`<p class="odc-note">${esc(e.message)}</p>`}
}


/* ---- 급등 준비 조건 (급등 준비·신호 검증이 같은 기준을 씀) ---- */
const SIG_DEF={on:[1,1,1,1,1],c24:3,oi:8,fr:0,cvd:'both',ratio:1.3,pos:40};
function sigP(){try{const v=JSON.parse(localStorage.getItem('od-sig')||'null');return v?{...SIG_DEF,...v,on:(v.on||SIG_DEF.on).slice(0,5)}:{...SIG_DEF,on:[...SIG_DEF.on]}}catch(e){return{...SIG_DEF,on:[...SIG_DEF.on]}}}
function sigSave(P){localStorage.setItem('od-sig',JSON.stringify(P))}
function sigCond(d,P){const C=[
  d.doi!=null&&d.c24!=null?(Math.abs(d.c24)<=P.c24&&d.doi>=P.oi):null,
  d.fr!=null?d.fr<P.fr:null,
  d.cvd!=null?(P.cvd==='24'?d.cvd>0:d.cvd>0&&d.cvd4>0):null,
  d.up!=null?(d.up>0&&d.up>=d.dn*P.ratio):null,
  d.pos!=null?d.pos<=P.pos/100:null].map((v,i)=>P.on[i]?v:null);
  return{C,hits:C.filter(x=>x===true).length,max:P.on.filter(Boolean).length}}
function sigText(P){const sg=v=>(v>=0?'+':'')+v;return[
  `가격은 24시간 ±${P.c24}% 안, 미결제약정은 ${sg(P.oi)}% 이상 변화`,
  `펀딩비 ${P.fr}% 미만`,
  P.cvd==='24'?'24시간 CVD가 플러스':'24시간 CVD와 최근 4시간 CVD가 모두 플러스',
  `현재가 위 +8% 안의 숏 청산 추정 물량이 아래 롱 청산보다 ${P.ratio}배 이상`,
  `48시간 고저 범위의 아래쪽 ${P.pos}% 안에 가격이 있음`]}
/* ---- 가격 알림선: 이 기기 저장 + (설정했으면) 알림 워커로 올림 ---- */
function workerCfg(){try{const w=JSON.parse(localStorage.getItem('od-worker')||'null');return w&&w.url&&w.key?w:null}catch(e){return null}}
/* ---- 폰 알림 워커 상태: /health 를 30분에 한 번 보고, 헤더 '📱 폰 알림' 옆 점으로 보여요 ---- */
var WORKER_V=16;
/* ---- 차트 시간: Lightweight Charts는 받은 시각을 늘 UTC로 적어서, 그대로 넣으면 한국에서는 9시간 늦게 보여요. 봉 시각(초)에 이 기기의 시차를 더해 시간 축과 십자선을
   사이트의 다른 시각과 맞춰요. 하루 봉(day)은 날짜가 밀리지 않게 그대로 ---- */
const CHART_TZ=-new Date().getTimezoneOffset()*60,CHART_LOC={locale:'ko-KR',dateFormat:'yyyy-MM-dd'},chartT=(sec,day)=>sec+(day?0:CHART_TZ);
/* ---- 차트 조작: 휠·세로로 끌기는 페이지 스크롤로 넘기고, 확대는 Ctrl(맥은 ⌘)+휠·두 손가락·아래 시간 축 끌기로 ----
   (Lightweight Charts 기본값은 차트 위 휠이 차트를 확대해서 페이지가 안 내려가요) */
const CHART_NAV={handleScroll:{mouseWheel:false,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:false,pinch:true,axisPressedMouseMove:{time:true,price:true},axisDoubleClickReset:true}};
function chartNav(chart,el){if(!chart||!el||el.dataset.odNav)return;el.dataset.odNav=1;
  el.addEventListener('wheel',e=>{const ts=chart.timeScale();
    if(e.ctrlKey||e.metaKey){e.preventDefault();const bs=ts.options().barSpacing||6;ts.applyOptions({barSpacing:Math.max(.5,Math.min(60,bs*(e.deltaY<0?1.15:1/1.15)))});return}
    if(Math.abs(e.deltaX)>Math.abs(e.deltaY)*1.2){e.preventDefault();const bs=ts.options().barSpacing||6;ts.scrollToPosition(ts.scrollPosition()-e.deltaX/bs,false)}},{passive:false})}
function whGet(){try{return JSON.parse(localStorage.getItem('od-wh')||'null')}catch(e){return null}}
async function workerHealth(force){const w=workerCfg();if(!w)return{ok:false,none:true};const c=whGet();if(!force&&c&&c.url===w.url&&Date.now()-c.t<30*60e3)return c;
  const t0=Date.now();let o;try{const r=await tfetch(w.url.replace(/\/+$/,'')+'/health?json=1',{headers:{'x-key':w.key}},10000);const h=await r.json().catch(()=>null);
    o={t:Date.now(),url:w.url,ok:r.ok&&!!h&&h.v!=null,code:r.status,ms:Date.now()-t0,v:h&&h.v!=null?h.v:null,good:!!(h&&h.ok),keyOk:!!(h&&h.keyOk),tg:!!(h&&h.tg),kv:!!(h&&h.kv),chat:!!(h&&h.chat),cfgFrom:h&&h.cfgFrom||null,cron:h&&h.cron||null}}
  catch(e){o={t:Date.now(),url:w.url,ok:false,code:0}}
  try{localStorage.setItem('od-wh',JSON.stringify(o))}catch(e){}phPaint();try{dispatchEvent(new Event('od-wh'))}catch(e){}return o}
function phState(){const w=workerCfg();if(!w)return['var(--mute)','폰 알림: 이 기기는 워커와 연결 안 됨 (사이트를 꺼도 오는 알림은 워커에서 보내요)','이 기기는 연결 안 됨'];const h=whGet();
  if(!h||h.url!==w.url)return['var(--mute)','폰 알림 워커 확인 중','확인 중'];if(!h.ok)return['var(--bad)','폰 알림 워커에 연결이 안 돼요'+(h.code?` (HTTP ${h.code})`:''),'연결 안 됨'];
  if(!h.keyOk)return['var(--bad)','폰 알림 워커: SITE_KEY가 맞지 않아요','SITE_KEY 다름'];if((h.v||0)<WORKER_V)return['var(--act)',`폰 알림 워커가 옛 버전(v${h.v})이에요. 새 코드로 바꿔 주세요`,`옛 버전 (v${h.v})`];
  if(!h.good)return['var(--act)','폰 알림 워커 설정이 덜 됐어요. 폰 알림 페이지의 "워커 상태 보기"를 눌러 보세요','설정이 덜 됨'];return['var(--ok)','폰 알림 워커 정상','정상']}
function phPaint(){const a=document.querySelector('nav.top a.od-ph');if(!a)return;const [c,t]=phState();let d=a.querySelector('.od-phd');
  if(!d){d=document.createElement('i');d.className='od-phd';d.style.cssText='display:inline-block;width:7px;height:7px;border-radius:50%;margin-left:5px;vertical-align:middle';a.appendChild(d)}d.style.background=c;a.title=t;a.setAttribute('aria-label','폰 알림 · '+t)}
async function workerPut(path,body){const w=workerCfg();if(!w)return{skipped:true};const r=await fetch(w.url.replace(/\/$/,'')+path,{method:'POST',headers:{'content-type':'application/json','x-key':w.key},body:JSON.stringify(body)});const o=await r.json().catch(()=>({}));if(!r.ok)throw new Error(o.error||('HTTP '+r.status));return o}
/* od-lines = 선 {id, sym, price, sc, dir, note, at}. 끝난 선은 지우지 않고 x(끝난 시각)를, 가격이 닿은 것이면 h(그때 가격)도 적어서 30일 남겨 둬요. 그래야 다른 기기나 워커에 남은 옛 목록 때문에 되살아나지 않아요.
   워커(v15부터)와는 고칠 때마다, 그리고 5분마다 맞춰요(lineSync). 5분마다는 받아 와서 합치고, 워커에 없는 것이 여기 있을 때만 올려요. od-ln-w = 맞춘 때 */
const lnAll=()=>{const L=LS.get('od-lines',[]);return Array.isArray(L)?L:[]},getLines=()=>lnAll().filter(l=>l&&!l.x);
/* 같은 선이면 끝난 쪽, 그중에서도 가격이 닿은 쪽을 남겨요. 워커의 lineMerge와 같은 규칙 */
function lnMerge(...Ls){const M=new Map(),old=Date.now()-30*864e5;for(const l of Ls.flat())if(l&&l.id!=null){const o=M.get(l.id);if(!o||l.x&&!o.x||l.h!=null&&o.h==null)M.set(l.id,l)}return[...M.values()].filter(l=>!l.x||l.x>old)}
const lnPut=L=>{LS.set('od-lines',L);dispatchEvent(new Event('od-lines'))};
const lnRing=l=>{const m=(Date.now()-l.x)/6e4|0;notify(`${l.sym} ${l.dir==='above'?'상향 돌파':'하향 이탈'} ${l.price}`,`${m>2?m+'분 전':'지금'} ${l.h}${l.note?' · '+l.note:''}`,{side:l.dir==='above'?'B':'S',href:'./view.html#'+l.sym,ring:m<10?1:0})};
const lineAdd=l=>{lnPut([...lnAll(),l]);return lineSync(true)},lineDel=id=>{lnPut(lnAll().map(l=>l.id===id?{id,x:Date.now()}:l));return lineSync(true)};
async function lineSync(now){const w=workerCfg(),v=(whGet()||{}).v>=15;if(!w||!now&&!v)return{skipped:true};if(!now&&Date.now()-LS.get('od-ln-w',0)<29e4)return{};LS.set('od-ln-w',Date.now());
  try{const A=lnAll();let o={};if(!now){const r=await tfetch(w.url.replace(/\/+$/,'')+'/lines',{headers:{'x-key':w.key}},8000);if(!r.ok)throw new Error('HTTP '+r.status);o={lines:await r.json()}}
    if(now||JSON.stringify(lnMerge(o.lines,A))!==JSON.stringify(o.lines))o=await workerPut('/lines',v?A:A.filter(l=>!l.x));/* 옛 워커는 합치지 못하고 끝난 선도 몰라서 살아 있는 선만 */
    if(!Array.isArray(o.lines))return o;const B=lnAll(),on=new Set(B.filter(l=>!l.x).map(l=>l.id)),M=lnMerge(B,o.lines);if(JSON.stringify(M)!==JSON.stringify(B))lnPut(M);
    /* 워커가 먼저 본 선이면 여기서도 알려요 */for(const l of M)if(l.h!=null&&on.has(l.id)&&Date.now()-l.x<36e5)lnRing(l);return o}
  catch(e){if(now)toast('폰 알림 워커에 못 올렸어요',e.message+'. 5분 뒤에 다시 올려요');return{error:e.message}}}
/* 폰 알림 워커와 같이 쓰는 코드(worker/odesk-alert.js): 알림선, 새 상장, 급등, 폰 알림 미리 보기. 필요할 때만 불러와요. 파일이 바뀌면 여기 번호만 올려요 */
let ODW=null;const workerMod=()=>ODW=ODW||import('./worker/odesk-alert.js?v=32').then(m=>m.default).catch(e=>{ODW=null;throw e});
/* 알림선은 워커와 같은 코드(lines)로 봐요. 거래소마다 이름과 묶음 단위가 다른 코인을 거기서 맞춰요. 안 보이는 탭에서도 1분마다 보고, 다른 탭이 방금 봤으면(od-ln-at) 넘어가요 */
async function checkLinesHere(){await lineSync();const L=getLines();if(!L.length||Date.now()-LS.get('od-ln-at',0)<50e3)return;LS.set('od-ln-at',Date.now());try{const{hit}=await(await workerMod()).lines.check(L);if(!hit.length)return;
  const on=new Set(getLines().map(l=>l.id)),H=hit.filter(({l})=>on.has(l.id)).map(({l,p})=>({...l,x:Date.now(),h:p}));if(!H.length)return;lnPut(lnMerge(lnAll(),H));H.forEach(lnRing);lineSync(true)}catch(e){}}
setInterval(checkLinesHere,60e3);setTimeout(checkLinesHere,5000);
/* ---- 새 상장 되돌림: 어느 페이지를 열어 둬도 이 기기에서 확인해요 (규칙과 계산은 워커와 같은 listing) ----
   10분마다(폰과 데이터 절약은 30분) 업비트·빗썸 원화 마켓과 바이낸스 현물 목록을 지난번과 견주고, 진행 중인 상장은 1분마다 때가 된 일을 해요. 탭이 여러 개면 한 탭만.
   이 기기 저장: od-ul-upk·btk·bnk 지난 목록 · od-ul-upl 진행 중 · od-ul-log 기록 · od-ul-at {t 목록을 본 때, ok 세 곳을 다 본 때, e 못 본 까닭}. 바뀌면 'od-ul'을 보내서 홈과 상장 되돌림 화면이 다시 그려요 ---- */
const isPhone=()=>matchMedia('(hover:none)').matches||!!(navigator.connection&&navigator.connection.saveData);
const ULN={up:'업비트 원화',bt:'빗썸 원화',bn:'바이낸스 현물'},UKEY=['upk','btk','bnk'],ulOpen=bu=>LS.get('od-ul-upl',[]).filter(x=>!x.done&&!x.o&&(x.v==='bu')===!!bu);/* 급등 되돌림(v: 'bu')도 같은 목록과 기록에 있어요 */
const USTATE={get:async k=>localStorage.getItem('od-ul-'+k),put:async(k,v)=>{try{localStorage.setItem('od-ul-'+k,v)}catch(e){}}};
/* 업비트는 브라우저 요청을 10초에 1번만 받아서 차례를 기다리고, 원화 시세는 다른 화면이 받아 둔 값을 같이 써요 */
const ulGet=async u=>{if(!u.startsWith('https://api.upbit.com/'))return u.includes('api.bithumb.com')?fjson(u):binTry(()=>fjson(u));
  if(/\/ticker\?/.test(u)){const o=await upbitAny(60e3);return u.split('markets=')[1].split(',').map(m=>({market:m,trade_price:(o.m[m.slice(4)]||[])[0]}))}
  await upbitSlot();const r=await tfetch(u);if(r.status===429)upbitHold(20e3);if(!r.ok)throw new Error('업비트 HTTP '+r.status);return r.json()};
/* 1회 손실 한도: 상장 되돌림에 넣은 값(비워 두면 0), 넣은 적이 없으면 과매도 반등이나 진입 전 점검에 넣은 값 */
const ulRisk=()=>{const r=k=>(LS.get(k,{})||{}).risk;return Math.max(0,+(r('od-ul')??(r('od-os')||r('od-plan')))||0)};
/* 같은 신호는 하나로: 상장한 곳과 코인이 같고 신호 시각(없으면 거래 시작)이 3시간 안이면 같은 상장. 폰에 보낸 값(ph 1, 결과까지면 2)이 먼저고, 그다음은 나중에 계산한 것보다 그때 잡은 것 */
function ulMerge(G,e){const at=x=>x.ta||x.st||x.t,i=G.findIndex(x=>x.b===e.b&&(x.v||'up')===(e.v||'up')&&Math.abs(at(x)-at(e))<3*36e5),o=G[i];if(!o){G.unshift({...e});return}
  const end=x=>x.k==='list-end',res=x=>({k:'list-end',o:x.o,pct:x.pct,R:x.R,f:x.f,h:x.h,Rh:x.Rh});
  if((e.ph||0)>(o.ph||0))G[i]={...o,...e,...(end(o)&&!end(e)?res(o):{}),late:e.late};
  else if(end(e)){if(!end(o))Object.assign(o,res(e))}else if(e.k==='list'&&(e.ph||0)===(o.ph||0)&&(o.k==='list-no'||(o.late&&!e.late)))G[i]={...e}}
/* ---- 폰과 같은 값으로 (워커 v15부터) ----
   폰 알림 워커는 Bybit, 이 사이트는 바이낸스 값으로 계산해서 같은 신호도 가격과 손절이 달라요. 워커가 연결돼 있으면 진행 중인 신호와 결과를 2분마다 읽어서, 폰에 보낸 신호는 그 값 그대로(ph: 1) 목록과 기록에 넣고
   결과도 폰이 낸 것(ph: 2)을 써요. 이 기기가 아직 알리지 않은 신호면 폰과 같은 글로 알려요. 폰에 없는 신호는 때가 되고 8분(UL.PH)을 기다렸다가 여기서 계산해요.
   이 기기 저장: od-ul-w {t 읽으려고 한 때, ok 읽은 때, s 마지막으로 받은 기록의 시각, list·burst 워커가 보고 있는지} ---- */
const phOn=()=>{const w=workerCfg(),h=whGet();return!!(w&&h&&h.url===w.url&&h.good&&h.keyOk&&h.v>=15)};
async function ulPull(L){const w=workerCfg(),Z=LS.get('od-ul-w',{});LS.set('od-ul-w',{...Z,t:Date.now()});
  const r=await tfetch(w.url.replace(/\/+$/,'')+'/open?since='+Math.max(0,(Z.s||0)-6e5),{headers:{'x-key':w.key}},8000),d=r.ok&&await r.json();if(!d||!Array.isArray(d.open)||!Array.isArray(d.ev))throw new Error('HTTP '+r.status);
  const now=Date.now(),DAY=L.UL.HOLD*36e5,was=localStorage.getItem('od-ul-upl')||'[]',P=JSON.parse(was),G=LS.get('od-ul-log',[]),g0=JSON.stringify(G),out=[],fin=Number.isFinite,near=(x,y)=>x.b===y.b&&(x.v||'up')===(y.v||'up')&&Math.abs((x.st||x.t)-(y.st||y.t))<3*36e5;
  const O=d.open.filter(y=>y&&y.b&&y.s&&fin(y.ta)&&fin(y.e)&&fin(y.sl)&&fin(y.sp));
  for(const y of O){const i=P.findIndex(x=>near(x,y)),x=P[i];if(x&&x.ph&&x.ta===y.ta){x.pf=y.pf;continue}
    const{b,v,s,m,u,nb,t,st,r1,vh,f,ta,e,sl,sp,hi,fr,nf,pf,o}=y,z={b,v,s,m,u,nb,t,st,r1,vh,f,ta,e,sl,sp,hi,fr,nf,pf,o,ph:1};i<0?P.push(z):P[i]=z;ulMerge(G,{k:'list',v,b,s,p:e,sl,sp,hi,fr,st,ta,x:f,r1,vh,t:ta,ph:1});
    if(!(x&&x.ta)&&!o&&fin(hi)&&now<st+(v==='bu'?L.BU:L.UL).LATE*6e4)out.push(L.sig(z,{flushRisk:ulRisk()}))}
  for(const e of d.ev.filter(e=>e&&e.b&&/^list/.test(e.k)).sort((a,b)=>a.t-b.t)){const end=e.k==='list-end';ulMerge(G,{...e,ph:end?2:e.k==='list'?1:undefined});if(!end)continue;
    /* 이 기기가 보고 있던 신호의 결과: 24시간이 지났으면 끝난 것으로(done), 펀딩비 때문에 먼저 정리한 것이면 그때까지 남겨 둠(o) */
    const x=P.find(x=>x.ph&&x.ta===e.ta&&x.b===e.b&&!x.done&&!x.o);if(!x)continue;const live=now<x.ta+DAY;if(now<x.ta+2*DAY&&fin(e.pct)&&fin(e.R))out.push(live?L.pay(x,e,now):L.end(x,e));if(live)x.o=e.o;else x.done=1}
  for(const y of O)if(y.o){const x=P.find(x=>x.ph&&x.ta===y.ta&&x.b===y.b);if(x)x.o=y.o}
  const p=JSON.stringify(P),g=JSON.stringify(G.slice(0,CAP['od-ul-log'])),ch=p!==was||g!==g0;if(p!==was)LS.set('od-ul-upl',P);if(g!==g0)LS.set('od-ul-log',G.slice(0,CAP['od-ul-log']));
  LS.set('od-ul-w',{t:now,ok:now,s:Math.max(Z.s||0,...d.ev.map(e=>+e.t||0)),list:!!d.list,burst:!!d.burst});return{out,ch}}
/* bu = 급등 되돌림이 찾은 코인. 상장 목록은 보지 않고 계산과 기록만 해요 */
let ULP=null;const listTick=(force,bu)=>ULP?bu?ULP.then(()=>listTick(force,bu)):force?ULP:Promise.resolve(null):ULP=listTick0(force,bu).finally(()=>{ULP=null});
async function listTick0(force,bu){const now=Date.now(),A=LS.get('od-ul-at',{}),P=LS.get('od-ul-upl',[]),every=isPhone()?30:10;
  /* 새로 보이는데 아직 거래가 시작되지 않은 코인이 있으면 처음 3시간은 1분마다 목록을 다시 봐요 */
  const list=!bu&&(!!force||now-(A.t||0)>=(P.some(x=>!x.st&&now-x.t<3*36e5)?1:every)*60e3);
  const pull=phOn()&&now-(LS.get('od-ul-w',{}).t||0)>=(force||bu?2e4:P.some(x=>x.st&&!x.ta&&!x.done&&now>x.st)?5e4:11e4);if(!list&&!P.length&&!bu&&!pull)return null;
  const go=async()=>{const first=UKEY.some(k=>!localStorage.getItem('od-ul-'+k)),say=d=>{dispatchEvent(new CustomEvent('od-ul',{detail:d}));return d};if(list)LS.set('od-ul-at',{...A,t:now});
    const ring=L=>{for(const o of L){const i=o.indexOf('\n'),h=o.slice(0,i<0?o.length:i),b=h.includes('급등 되돌림');notify(h,i<0?'':o.slice(i+1),{side:h.includes('되돌림 숏 후보')?'S':'',href:b?'./burst.html':'./listing.html',from:b?'급등 되돌림':'상장 되돌림',ring:1})}};
    try{const eng=(await workerMod()).listing,W=pull&&await ulPull(eng).catch(()=>null);if(W)ring(W.out);if(!list&&!bu&&!LS.get('od-ul-upl',[]).length)return W&&W.ch?say({errs:[],ev:0}):null;
      const Z=LS.get('od-ul-w',{}),PH=phOn()&&Date.now()-(Z.ok||0)<6e5?Z:null,r=await eng.run({STATE:USTATE,LIST:list,GET:ulGet,BU:bu,PH},{flushRisk:ulRisk()}),bad=r.errs.filter(x=>/ 목록 /.test(x));
      if(list)LS.set('od-ul-at',{t:bad.length<3?Date.now():Date.now()-(every-2)*60e3,ok:bad.length?A.ok:Date.now(),e:bad.join(' · ')||undefined});
      if(r.ev.length){const G=LS.get('od-ul-log',[]);for(const e of r.ev)ulMerge(G,e);LS.set('od-ul-log',G.slice(0,CAP['od-ul-log']))}
      ring(r.out);return say({list,first,errs:r.errs,ev:r.ev.length})}
    catch(e){if(list)LS.set('od-ul-at',{t:Date.now()-(every-2)*60e3,ok:A.ok,e:e&&e.message||String(e)});return say({list,first,errs:[e&&e.message||String(e)],ev:0})}};
  return navigator.locks?navigator.locks.request('od-ul',{ifAvailable:!force&&!bu},l=>l?go():null):go()}
/* ---- 급등 되돌림: 어느 페이지를 열어 둬도 한 시간에 한 번, 방금 끝난 한 시간에 거래가 터진 코인을 찾아요 (규칙은 워커와 같은 listing.buHit) ----
   전체 시세를 한 번 받아 24시간 거래대금이 한두 시간 전(od-bu-snap)의 1.5배를 넘은 코인만 1시간 봉을 받아요. 앞 시간에 적어 둔 값이 없으면 적기만 하고 다음 시간부터 봐요.
   full(급등 되돌림 페이지를 열 때)이면 하루 변동 폭이 4%를 넘는 코인의 봉을 모두 받아 최근 24시간을 채워요. 찾은 코인은 listTick이 워커와 같은 코드로 계산하고 적어요. onProg(끝난 수, 전체 수, 막혀서 기다리는 중이면 true)
   이 기기 저장: od-bu-snap [{t, v:{선물: 24시간 거래대금(천 달러)}}] 두 번 치 · od-bu-at {T 마지막으로 본 시간, t 그때, ok 제대로 본 때, f 모두 훑은 때} ---- */
let BUP=null;const buScan=(full,onProg)=>BUP?full?BUP.catch(()=>{}).then(()=>buScan(full,onProg)):BUP:BUP=buScan0(full,onProg).finally(()=>{BUP=null});
async function buScan0(full,onProg){const H=36e5,F='https://fapi.binance.com',T=Math.floor(Date.now()/H)*H,seen=()=>(LS.get('od-bu-at',{}).T||0)>=T;if(!full&&(Date.now()-T<40e3||seen()||binBlock()))return null;
  const go=async()=>{if(!full&&seen())return null;
    const[{listing:{BU,buHit}},TK,COIN]=await Promise.all([workerMod(),binTry(()=>fjson(F+'/fapi/v1/ticker/24hr')),binCoins().catch(()=>null)]),now=Date.now(),S=LS.get('od-bu-snap',[]),A=LS.get('od-bu-at',{});
    const all=TK.filter(x=>/USDT$/.test(x.symbol)&&!/_|^(PAXG|XAUT)USDT$/.test(x.symbol)&&(!COIN||COIN.has(x.symbol))&&!isStable(x)&&now-x.closeTime<2*H),o=S.find(s=>s.t<=T-H+6e5&&s.t>T-6*H);
    const pick=all.filter(x=>+x.quoteVolume>=BU.Q&&(full?x.highPrice>=(1+BU.R/100)*x.lowPrice:o&&x.quoteVolume/1e3>=BU.SNAP*(o.v[x.symbol]||0))),found=[];let at=0,dn=0,bad=0;
    const one=async()=>{while(at<pick.length){const x=pick[at++];try{const K=await binTry(()=>fjson(`${F}/fapi/v1/klines?symbol=${encodeURIComponent(x.symbol)}&interval=1h&limit=${full?194:171}`),3,()=>onProg&&onProg(dn,pick.length,true)),k={t:K.map(r=>+r[0]),c:K.map(r=>+r[4]),q:K.map(r=>+r[7])};
          for(let i=K.length-1;i>=BU.N&&k.t[i]>=T-(full?24:1)*H;i--){const h=k.t[i]+H<=now&&buHit(k,i);if(h){found.push({b:symBase(x.symbol),v:'bu',s:x.symbol,m:symScale(x.symbol),t:now,st:k.t[i]+H,...h});break}}}catch(e){bad++}
        dn++;onProg&&onProg(dn,pick.length)}};await Promise.all(Array.from({length:8},one));
    if(bad>Math.max(2,pick.length*.1)){const b=binBlock();throw b?binErr(b):new Error(`${pick.length}종목 중 ${bad}종목의 봉을 받지 못했어요`)}
    if(!S[0]||S[0].t<T)LS.set('od-bu-snap',[{t:now,v:Object.fromEntries(all.map(x=>[x.symbol,Math.round(x.quoteVolume/1e3)]))},...S].slice(0,2));
    LS.set('od-bu-at',{T,t:now,ok:full||o?now:A.ok,f:full?now:A.f});if(found.length)await listTick(false,found.sort((a,b)=>a.st-b.st));dispatchEvent(new CustomEvent('od-ul'));return{all:all.length,n:pick.length,found:found.length}};
  return navigator.locks?navigator.locks.request('od-bu',{ifAvailable:!full},l=>l?go():null):go()}
/* 반등 숏(surge.js)은 다른 화면에서는 필요할 때 불러와요 */
let SGP=null;const surgeMod=()=>typeof SURGE!=='undefined'?Promise.resolve(SURGE):SGP||(SGP=new Promise((ok,no)=>{const s=document.createElement('script');s.src='./surge.js?v=2';s.onload=()=>ok(SURGE);s.onerror=()=>{SGP=null;s.remove();no(new Error('surge.js'))};document.head.appendChild(s)}));
setTimeout(()=>{const f=()=>{listTick();buScan().catch(()=>{});if(!isPhone()&&/\/surge(\.html)?$/.test(location.pathname))surgeMod().then(m=>m.tick()).catch(()=>{})};f();setInterval(f,60e3)},9e3);addEventListener('storage',e=>{if(/^od-(ul-(upl|log|at)|bu-at)$/.test(e.key||''))dispatchEvent(new CustomEvent('od-ul'))});
/* 어디 값인지: 폰에 보낸 신호와 같은 값인지, 폰에는 없던 신호인지. 워커와 연결된 기기에서만 붙여요. 바이낸스 현물 상장은 워커가 보지 않아서 늘 사이트에서만 나와요 */
const phTag=x=>x.ph?' <span class="mu" title="폰에 보낸 알림과 같은 값이에요. Bybit 선물 가격으로 계산해요">폰 알림 값</span>':phOn()&&x.ta&&!x.late?' <span class="mu" title="폰 알림에는 없던 신호예요. 바이낸스 선물 가격으로 여기서 계산했어요">사이트에서만</span>':'';
/* 거래가 시작된 지 7일이 안 된 코인이면 [상장한 곳, 시작 시각]. 바이낸스 선물 이름으로도 찾아요 (업비트 MEME2 = 바이낸스 MEME) */
const ulNew=b=>{const now=Date.now(),L=[...LS.get('od-ul-upl',[]),...LS.get('od-ul-log',[])].filter(x=>x.v!=='bu'&&x.k!=='list-no'&&x.st<=now&&now-x.st<7*864e5&&(x.b===b||x.s&&symBase(x.s)===b)).sort((x,y)=>y.st-x.st)[0];return L?[L.v||'up',L.st]:null},
  ulDays=t=>Math.floor((Date.now()-t)/864e5)+1,ulWhen=t=>new Date(t).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const listTxt=b=>{const z=ulNew(b);return z?`${ULN[z[0]]}에 새로 상장된 지 ${ulDays(z[1])}일째예요 (${ulWhen(z[1])} 거래 시작).${Date.now()-z[1]<864e5?' 과거 상장 410번 중 71%는 거래 시작 30분 뒤보다 24시간 뒤가 더 낮았어요.':''}`:''};
const listTag=b=>{const z=ulNew(b);return z?`<span class="tg" title="${esc(listTxt(b))}">${ULN[z[0]].split(' ')[0]} 상장 ${ulDays(z[1])}일째</span>`:''};
/* 진입 전 점검에서 건 제한 시간: 어느 페이지에서든 시간이 되면 한 번 알림 */
function checkPlanTm(){try{const L=JSON.parse(localStorage.getItem('od-plan-tm')||'[]'),now=Date.now();let ch=false;for(const x of L){if(x.due<=now&&!x.done){const F=JSON.parse(localStorage.getItem('od-plan-tm')||'[]').find(y=>y.id===x.id);if(!F||F.done)continue;x.done=1;ch=true;notify(`${x.sym} ${x.side==='S'?'숏':'롱'} 제한 시간이 지났어요`,x.why?`근거가 아직 유효한가요? ${x.why}`:'내 방향으로 안 갔으면 나올지 정해요',{side:'S',href:'./plan.html',from:'진입 전 점검',ring:1})}}if(ch)localStorage.setItem('od-plan-tm',JSON.stringify(L))}catch(e){}}
setInterval(checkPlanTm,5000);setTimeout(checkPlanTm,1500);
/* 저절로 저장: 열어 두면 한 시간에 한 번 깃허브에, 여섯 시간에 한 번 내 워커에. 탭이 여러 개면 한 탭만 */
async function saveTick(){if(Date.now()-(+localStorage.getItem('od-siglog-t')||0)>36e5){LS.set('od-siglog-t',Date.now());keepStore();await sigLogFill().catch(()=>{});await sigSync().catch(()=>{})}await bkPush().catch(()=>{});bkPaint()}
setTimeout(saveTick,9e3);setInterval(saveTick,10*60e3);
/* ---- 지금과 같은 청산 추정 모델 ---- */
const LEV=[[10,.25],[20,.25],[25,.2],[50,.2],[100,.1]],MMR=.005;
function clusters(st,cs,price){const n=cs.length,smn=new Float64Array(n+1).fill(Infinity),smx=new Float64Array(n+1).fill(-Infinity);
  for(let k=n-1;k>=0;k--){smn[k]=Math.min(smn[k+1],cs[k].l);smx[k]=Math.max(smx[k+1],cs[k].h)}
  let up=0,dn=0,ci=0;for(let i=1;i<st.length;i++){const a=st[i],d=a.oiu-st[i-1].oiu;if(d<=0)continue;const p=a.mp;if(!p)continue;
    while(ci<n&&cs[ci].t<a.time)ci++;const mn=smn[ci],mx=smx[ci],ls=a.lsr/(1+a.lsr);
    for(const [lev,w] of LEV){const lp=p*(1-1/lev+MMR),sp=p*(1+1/lev-MMR);
      if(!(mn<=lp)&&lp>=price*.92&&lp<price)dn+=d*ls*w;if(!(mx>=sp)&&sp<=price*1.08&&sp>price)up+=d*(1-ls)*w}}
  return{up,dn}}

/* ---- 코인 하나: 매시 조건 계산 ---- */
function btSeries(c,mult){const H=3600e3;const K=c.k;if(K.length<60)return null;const n=K.length;
  const oiAt=(()=>{let p=0;return T=>{while(p+1<c.oi.length&&c.oi[p+1][0]<=T)p++;return c.oi[p]&&c.oi[p][0]<=T?c.oi[p][1]:null}})();
  const oiAt2=(()=>{let p=0;return T=>{while(p+1<c.oi.length&&c.oi[p+1][0]<=T)p++;return c.oi[p]&&c.oi[p][0]<=T?c.oi[p][1]:null}})();
  let fp=0,sp=0,cp=0;const S=[];
  for(let i=0;i<n;i++){const T=K[i][0]+H,price=K[i][4];const r={T,price,hi:K[i][2],lo:K[i][3]};S.push(r);if(i<48)continue;
    r.c24=(price/K[i-24][4]-1)*100;const o=oiAt(T),o0=oiAt2(T-24*H);r.doi=o&&o0?(o/o0-1)*100:null;
    while(fp+1<c.fr.length&&c.fr[fp+1][0]<=T)fp++;r.fr=c.fr[fp]&&c.fr[fp][0]<=T?c.fr[fp][1]:null;
    if(c.st&&c.st.length){while(sp<c.st.length&&c.st[sp].time*1000+H<=T)sp++;/* Gate 행은 그 시각부터 1시간 구간: 끝난 구간만 */
      if(sp>=24){let s24=0,s4=0;for(let q=sp-24;q<sp;q++){const a=c.st[q],v=(a.lt-a.stk)*mult*a.mp;s24+=v;if(q>=sp-4)s4+=v}r.cvd=s24;r.cvd4=s4}
      if(sp>=168){let s7=0,vol=0;for(let q=sp-168;q<sp;q++){const a=c.st[q];s7+=(a.lt-a.stk)*mult*a.mp;vol+=(a.lt+a.stk)*mult*a.mp}r.cvd7=s7;r.cvdr7=vol?s7/vol:null}
      while(cp<c.cs.length&&c.cs[cp].t*1000<T)cp++;
      if(cp>=48&&sp>=48){const cs=c.cs.slice(cp-48,cp),st=c.st.slice(sp-48,sp);const pg=price/(c.scale||1),k=clusters(st,cs,pg);r.up=k.up;r.dn=k.dn;
        let Hh=-Infinity,Ll=Infinity;for(const x of cs){if(x.h>Hh)Hh=x.h;if(x.l<Ll)Ll=x.l}r.pos=Hh>Ll?(pg-Ll)/(Hh-Ll):null}}
    }
  /* 세력 흔적 지표 (1시간 봉 거래대금·미결제약정 기반) */
  const tv=K.map(k=>k[5]||0),cum=[0];for(const v of tv)cum.push(cum.at(-1)+v);const t24=i=>cum[i+1]-cum[i-23];
  const rg=i=>{let h=-Infinity,l=Infinity;for(let q=i-23;q<=i;q++){if(K[q][2]>h)h=K[q][2];if(K[q][3]<l)l=K[q][3]}return(h-l)/K[i][4]};
  const oiAt4=(()=>{let p=0;return T=>{while(p+1<c.oi.length&&c.oi[p+1][0]<=T)p++;return c.oi[p]&&c.oi[p][0]<=T?c.oi[p][1]:null}})();
  const oiAt3=(()=>{let p=0;return T=>{while(p+1<c.oi.length&&c.oi[p+1][0]<=T)p++;return c.oi[p]&&c.oi[p][0]<=T?c.oi[p][1]:null}})();
  for(let i=192;i<n;i++){const r=S[i],T=r.T,now=t24(i);let prev=0;for(let d=1;d<=7;d++)prev+=t24(i-24*d);prev/=7;r.vs=prev?now/prev:null;
    let rs=0;for(let d=1;d<=7;d++)rs+=rg(i-24*d);rs/=7;r.sq=rs?rg(i)/rs:null;
    const o=oiAt3(T-168*H);r.c7=(r.price/K[i-168][4]-1)*100;const on=oiAt4(T);r.doi7=o&&on?(on/o-1)*100:null;
    }
  {let p=0;for(let i=24;i<n;i++){const T=S[i].T;while(p+1<c.oi.length&&c.oi[p+1][0]<=T)p++;const o=c.oi[p]&&c.oi[p][0]<=T?c.oi[p][1]:null;const t=t24(i);S[i].oit=o&&t?o*S[i].price/t:null}}
  return S}

/* ---- 세력 흔적 조건 (신호 검증 '조합 찾기'·세력 의심 화면이 같이 씀) ---- */
const PUMP=[['⑥ 거래대금 급증','24시간 거래대금이 지난 7일 하루 평균의 2배 이상',r=>r.vs!=null?r.vs>=2:null],
  ['⑦ 변동성 압축','24시간 고저폭이 지난 7일 평균의 60% 이하',r=>r.sq!=null?r.sq<=.6:null],
  ['⑧ 레버리지 쏠림','미결제약정(달러)이 24시간 거래대금의 1.5배 이상',r=>r.oit!=null?r.oit>=1.5:null],
  ['⑨ 조용한 매집','7일 가격 ±8% 안, 미결제약정 7일 +25% 이상',r=>r.doi7!=null&&r.c7!=null?(Math.abs(r.c7)<=8&&r.doi7>=25):null],
  ['⑩ 펀딩 극단 음수','펀딩비 −0.02% 이하',r=>r.fr!=null?r.fr<=-0.02:null],
  ['⑪ CVD 매집','7일 가격은 +2% 이하인데, 7일 CVD가 그 기간 체결 금액의 +0.5% 이상 매수 우위 (바이낸스 선물은 평소 7일 CVD가 −2% 안팎이라 상위 5% 수준). 180일 검증에서는 이후 수익률·큰 움직임 모두 아무 때나와 차이가 없었어요',r=>r.cvdr7!=null&&r.c7!=null?(r.c7<=2&&r.cvdr7>=.005):null]];
const ALLN=['① 포지션 누적','② 펀딩 음수','③ 체결 매수 우위','④ 상단 숏 클러스터','⑤ 바닥권',...PUMP.map(x=>x[0])];
/* 10개 조건을 비트로: 참이면 1. 데이터 없으면 0 */
function allMask(r,P){if(r.c24==null)return 0;const g=sigCond(r,{...P,on:[1,1,1,1,1]});let m=0;g.C.forEach((v,i)=>{if(v===true)m|=1<<i});PUMP.forEach((x,i)=>{if(x[2](r)===true)m|=1<<(5+i)});return m}

/* 심볼 배율: 1000PEPEUSDT(앞) · SHIB1000USDT(뒤, 바이비트) → 1000. 바이낸스는 항상 앞에 붙임(1000SHIBUSDT) */
const STABLE_RE=/^(USDC|USD1|FDUSD|USDE|SUSDE|TUSD|DAI|USDD|PYUSD|RLUSD|USDP|BUSD|USDS|USD0|USDG|USDQ|USDF|USDT0|EURC|EURI|EURT|AEUR|XUSD|LISUSD|FRAX|GHO|CRVUSD)$/;
/* 스테이블코인: 이름 목록 또는 (가격 0.98~1.02이고 24시간 고저 폭 1% 미만) */
const isStable=x=>{const s=typeof x==='string'?x:x.symbol;if(STABLE_RE.test(String(s).replace(/USDT$/,'')))return true;if(typeof x==='object'){const p=+x.lastPrice,h=+x.highPrice24h,l=+x.lowPrice24h;if(p>.98&&p<1.02&&l>0&&(h-l)/l<.01)return true}return false};
const symScale=s=>{const m=String(s).match(/^(1000000|10000|1000)(?=[A-Z])|(1000000|10000|1000)USDT$/);return m?+(m[1]||m[2]):1};
const symBase=s=>String(s).replace(/USDT$/,'').replace(/^(1000000|10000|1000)|(1000000|10000|1000)$/g,'');
const BIN_ALIAS={PUMPFUNUSDT:'PUMPUSDT'};/* 이름이 다른 코인 */
/* ---- EVM 체인 원본 기록(공개 RPC). 무료 노드마다 기록을 남겨두는 기간과 한 번에 주는 양이 달라요 (2026-12-23 다시 확인)
   publicnode: 이더리움·BSC는 최근 1만 블록만(약 33시간 · 75분). 그보다 오래되면 '개인 토큰이 필요하다'는 오류. Base·Polygon·Avalanche는 7일 넘게. 토큰 주소는 한 번에 10개까지.
     BSC는 이동이 많은 토큰이면 2,900블록에 20초가 걸리고 30초를 넘기면 답이 없어서 2,000블록씩 (2026-12-26)
   Pocket Network(키 없음): 7일 넘게. 1분에 80번쯤까지 부르면 안 막혀요. 부를 때마다 다른 노드가 답하는데, 한 번에 500블록만 주는 노드가 때에 따라 셋에 하나에서 열에 아홉까지 섞여 있어요. 다시 부르면 돼요
   Arbitrum publicnode는 로그를 안 줘서 공식 RPC. 어느 노드도 못 버티는 구간은 '못 본 구간'으로 돌려줘요
   lg: [노드, 한 번에 볼 블록 수, 몇 시간 전까지, 한 번에 볼 토큰 수]
   ar: 지난 블록의 잔고까지 주는 노드, 앞의 것부터. Alchemy 공개 RPC(키 없음)는 BSC를 1년 전까지 바로 주지만 로그는 안 줘요. Pocket은 지난 잔고가 없는 노드가 거의 다인 때가 있어요 (2026-12-26 저녁에 66번 중 64번) ---- */
const EVM={bsc:{st:'https://bsc-rpc.publicnode.com',lg:[['https://bsc-rpc.publicnode.com',2000,1,10],['https://bsc.api.pocket.network',5000,168,50]],ar:['https://bnb-mainnet.g.alchemy.com/public','https://bsc.api.pocket.network']},
  eth:{st:'https://ethereum-rpc.publicnode.com',lg:[['https://ethereum-rpc.publicnode.com',9800,32.5,10],['https://eth.api.pocket.network',1000,168,50]]},
  base:{st:'https://base-rpc.publicnode.com',lg:[['https://base-rpc.publicnode.com',50000,1e6,10]]},
  arbitrum:{st:'https://arb1.arbitrum.io/rpc',lg:[['https://arb1.arbitrum.io/rpc',50000,1e6,30]]},
  optimism:{st:'https://mainnet.optimism.io',lg:[['https://mainnet.optimism.io',10000,1e6,10]]},
  polygon:{st:'https://polygon-bor-rpc.publicnode.com',lg:[['https://polygon-bor-rpc.publicnode.com',10000,720,10]]},
  avalanche:{st:'https://avalanche-c-chain-rpc.publicnode.com',lg:[['https://avalanche-c-chain-rpc.publicnode.com',10000,1e6,10]]}};
/* 노드마다 부르는 속도: 처음 몇 번은 바로, 그 뒤로는 1초에 정해진 만큼. back은 요청 제한에 걸렸을 때 쉴 시간(초), use는 이번에 쓰는 횟수(묶어 보내면 하나씩 세요).
   Pocket과 솔라나 노드의 한도는 인터넷 회선 하나에 걸려서, 열려 있는 탭끼리 남은 횟수를 같이 써요 (od-pocket, od-solrpc). 따로 세면 탭 둘이 서로 막혀요 */
const RB={},RLIM=h=>/pocket/.test(h)?['od-pocket',25,1.35,1]:/^solana-rpc/.test(h)?['od-solrpc',350,8,1]:/publicnode/.test(h)?['publicnode',20,9]:[h,10,8];
async function rpcSlot(U,back,use=1){const [k,cap,rate,tabs]=RLIM(new URL(U).host),sh=tabs&&navigator.locks,full=()=>({n:cap,t:Date.now()});
  const take=()=>{let b=RB[k]||(RB[k]=full());if(sh)try{b=JSON.parse(localStorage.getItem(k))||full()}catch(e){}
    const now=Date.now();b.n=Math.min(cap,b.n+Math.max(0,now-b.t)/1e3*rate);b.t=now;if(back)b.n=Math.min(b.n,-back*rate);else b.n-=use;
    if(sh)try{localStorage.setItem(k,JSON.stringify(b))}catch(e){}return back||b.n>=0?0:-b.n/rate*1e3};
  const w=sh?await navigator.locks.request(k,take):take();if(w)await new Promise(r=>setTimeout(r,w))}
/* 연결 오류는 4번까지, 요청 제한은 쉬었다가 7번까지 다시 해요(다른 노드가 또 있으면 re를 줄여서 빨리 넘어가요). 로그 요청이 30초를 넘기면 다시 해도 같아서 바로 알려요(slow). m이 [[메서드, 값]…]이면 묶어서 한 번에 보내고 답도 그 차례로 줘요 */
function rpcAt(U,ms=30000,re=3){let id=0;const one=([method,params])=>({jsonrpc:'2.0',id:++id,method,params});return async(m,p,use)=>{const L=Array.isArray(m)&&m;for(let n=0;;n++){await rpcSlot(U,0,use||L.length);let lim=false;
  try{const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),ms),Q=L?L.map(one):one([m,p]);let r,d;
    try{r=await fetch(U,{method:'POST',signal:ac.signal,headers:{'content-type':'application/json'},body:JSON.stringify(Q)});lim=r.status===429;if(lim||r.status>=500)throw new Error('HTTP '+r.status);d=await r.json()}finally{clearTimeout(tm)}
    const er=(Array.isArray(d)?d.find(x=>x.error)||{}:d).error;if(er){const e=new Error((typeof er==='string'?er:er.message)||'RPC 오류');lim=/rate limit|too many requests/i.test(e.message);e.rpc=!lim;throw e}
    if(!L)return d.result;const by=new Map(d.map(x=>[x.id,x.result]));return Q.map(x=>by.get(x.id))}
  catch(e){if(e.rpc)throw e;if(e.name==='AbortError'&&m==='eth_getLogs')throw Object.assign(new Error('응답이 너무 늦어요'),{slow:true});if(n>=(lim?2*re:re))throw new Error(e.name==='AbortError'?'응답이 너무 늦어요':lim?'요청 제한에 걸렸어요':e instanceof TypeError?NETMSG:e.message);if(lim)await rpcSlot(U,4+2*n);else await new Promise(r=>setTimeout(r,1500*(n+1)))}}}}
const evmRpc=c=>rpcAt(EVM[c].st);
/* 블록 기준: 지금 블록·시각·블록 간격(초) */
async function evmHead(c){const r=evmRpc(c),hx=n=>'0x'+n.toString(16);const head=parseInt(await r('eth_blockNumber',[]),16),bt=async n=>parseInt((await r('eth_getBlockByNumber',[hx(n),false])).timestamp,16);const back=Math.min(head-1,200000);const [tH,tB]=await Promise.all([bt(head),bt(head-back)]);return{head,tH,spb:(tH-tB)/back,bt}}
/* 로그: [from,to] 블록. 구간마다 그 나이를 버티는 노드로, 최근 것부터. flt.address는 토큰 여러 개도 되고, flt.topicSets면 조건을 여러 벌 물어요.
   결과 {logs, gap:[from,못 본 마지막 블록]|null, miss:[[못 본 블록 처음,끝]…], unH: 못 본 시간}.
   soft(로그 수 한도)를 주면 몇 구간이 실패해도 나머지를 돌려주고, 로그가 한도를 넘으면 거기까지만 봐요. 못 본 구간은 miss에 적고, 전부 실패할 때만 오류 */
async function evmLogs(c,flt,from,to,H,onProg,par=6,soft){const E=EVM[c],hx=n=>'0x'+n.toString(16),rng=[];let gapTo=null;
  const ageH=b=>(H.head-b)*H.spb/3600;
  for(let a=from;a<=to;){const ep=E.lg.find(x=>ageH(a)<=x[2]);if(!ep){const nx=Math.ceil(H.head-E.lg.at(-1)[2]*3600/H.spb);gapTo=Math.min(to,nx-1);a=nx;continue}
    /* 이 노드가 버티는 데까지만 자름 */
    const nxt=E.lg.filter(x=>x[2]<ep[2]).map(x=>Math.ceil(H.head-x[2]*3600/H.spb)).filter(b=>b>a).sort((x,y)=>x-y)[0];const end=Math.min(to,a+ep[1]-1,nxt?nxt-1:Infinity);rng.push([a,end,ep]);a=end+1}
  const {topicSets,...F0}=flt,TS=Array.isArray(topicSets)?topicSets:[null],AD=Array.isArray(F0.address)?F0.address:null;
  const J=rng.reverse().flatMap(([a,b,ep])=>{const G=[];if(AD)for(let i=0;i<AD.length;i+=ep[3])G.push(AD.slice(i,i+ep[3]));else G.push(null);return G.flatMap(ad=>TS.map(tp=>[a,b,ep[0],{...F0,...(ad?{address:ad}:{}),...(tp?{topics:tp}:{})}]))});
  const R=new Map(E.lg.map(x=>[x[0],rpcAt(x[0])])),out=[],bad=[];let dn=0,i=0,err=null;
  const get=async(a,b,u,f,k=0)=>{const cut=async(z,k)=>{const L=[];for(let x=a;x<=b;x+=z)for(const l of await get(x,Math.min(b,x+z-1),u,f,k))L.push(l);return L},half=Math.ceil((b-a+1)/2);
    for(let n=0;;n++)try{return await R.get(u)('eth_getLogs',[{...f,fromBlock:hx(a),toBlock:hx(b)}])}catch(e){
      /* 30초 안에 답이 없으면 읽을 것이 많은 구간이라 반으로 나눠서 (두 번까지) */
      if(e.slow&&k<2&&b>a)return cut(half,k+1);if(!e.rpc)throw e;
      /* Pocket 안의 한 노드만 못 주는 것이면 그대로 다시. 500블록만 주는 노드에 여덟 번 걸리면 500블록씩 나눠서. 양이 많다는 오류면 반으로 */
      if(/pocket/.test(u)&&/block range|server limit|beyond|unavailable|not found|missing|archive|state/i.test(e.message)){if(n<7)continue;const z=+(e.message.match(/maximum (\d{3,})/)||[])[1];if(z<=b-a)return cut(z,k)}
      if(b>a&&/range|limit|too many|exceed|large|size|10000|5000/i.test(e.message))return cut(half,k);throw e}};
  /* 노드가 둘이면 가까운 구간(publicnode)은 한꺼번에 시작하고, 나머지를 par줄로 받아요. 서로 기다리지 않게 */
  const near=Math.max(0,J.findIndex(x=>x[2]!==J[0][2]));
  await Promise.all(Array.from({length:Math.min(par+near,J.length)},async()=>{while(i<J.length){const [a,b,u,f]=J[i++];
    if(soft&&out.length>soft)bad.push([a,b]);else try{for(const l of await get(a,b,u,f))out.push(l)}catch(e){if(!soft)throw e;err=e;bad.push([a,b])}
    dn++;onProg&&onProg(dn,J.length,out.length)}}));
  if(err&&bad.length===J.length)throw err;
  const gap=gapTo!=null&&gapTo>=from?[from,gapTo]:null;return{logs:out,gap,...evmMiss([...bad,...(gap?[gap]:[])],H)}}
/* 못 본 구간을 겹치지 않게 합치고, 몇 시간인지 */
const evmMiss=(L,H)=>{const miss=[];for(const [a,b] of [...L].sort((x,y)=>x[0]-y[0])){const p=miss.at(-1);if(p&&a<=p[1]+1)p[1]=Math.max(p[1],b);else miss.push([a,b])}return{miss,unH:miss.reduce((s,[a,b])=>s+b-a+1,0)*H.spb/3600}};
const binSym=s=>{if(BIN_ALIAS[s])return BIN_ALIAS[s];const k=symScale(s);return k>1?k+symBase(s)+'USDT':String(s)};
/* 시간별 체결·미결제약정 묶음: 바이낸스 선물 1시간 봉(시장가 매수·매도) + 바이비트 미결제약정·롱숏 계정 비율.
   바이낸스 선물에 없는 코인만 Gate.io로 대체. 행 모양은 Gate contract_stats와 같게 맞춤(time=구간 시작 초, 크기는 코인 개수, 가격은 코인 1개 기준) */
let BYQ2=0;const byPace=async()=>{const t=Math.max(Date.now(),BYQ2);BYQ2=t+160;const w=t-Date.now();if(w>0)await new Promise(r=>setTimeout(r,w))};
/* 응답(헤더)이 ms 안에 안 오면 끊어요: 응답 없는 곳 하나가 페이지 갱신을 붙잡지 않게. 큰 목록의 본문 내려받기는 끊지 않음 */
async function tfetch(u,o={},ms=15000){const tk=BINRE.test(u)?await binSlot(u,o.signal):null,ac=new AbortController(),tm=setTimeout(()=>ac.abort(),ms);/* 바이낸스 차례를 기다린 시간은 제한에 넣지 않음 */
  try{return await fetch(u,{...o,signal:ac.signal,...(tk?{odSlot:tk}:{})})}catch(e){if(ac.signal.aborted){const x=new Error(`응답 없음 (${Math.round(ms/1000)}초)`);x.net=true;x.timeout=true;throw x}throw e}finally{clearTimeout(tm)}}
/* 브라우저에서는 요청 제한(CORS 헤더 없는 429)과 접속 차단·네트워크 끊김이 똑같이 '연결 실패'로 보여서 둘 다 적어요 */
const NETMSG='연결 실패 (요청 제한이거나 접속 차단)';
/* 브라우저가 영어로 주는 오류 글을 우리말로. 우리가 적은 글은 그대로 둬요 */
const errKo=e=>{const m=String(e&&e.message||e||'');return/failed to fetch|networkerror|load failed|network request failed/i.test(m)?NETMSG:/abort|timed? ?out/i.test(m)?'응답이 없어요':/^HTTP 429|rate.?limit|too many request/i.test(m)?'요청 제한에 걸렸어요':/^HTTP 5\d\d/.test(m)?`그쪽 서버 오류 (${m})`:/unexpected|json|undefined|null|not iterable|not a function/i.test(m)?'받은 자료가 예상과 달라요':m};
async function fjson(u){let to=0;for(let n=0;;n++){let r;try{if(u.includes('api.bybit.com'))await byPace();r=await tfetch(u)}catch(e){if(e&&e.binBlock)throw e;if(e&&e.timeout){if(to++<1)continue;throw e}
    if(n<3){await new Promise(x=>setTimeout(x,1500*2**n));continue}const x=new Error(NETMSG);x.net=true;throw x}
  if(BINRE.test(u)&&(r.status===429||r.status===418)){const h=binHost(u);throw binErr(binBlock(h)||{until:Date.now(),code:r.status},h)}
  if((r.status===429||r.status>=500)&&n<3){await new Promise(x=>setTimeout(x,1500*(n+1)));continue}if(!r.ok){const e=new Error('HTTP '+r.status);e.status=r.status;throw e}return r.json()}}
const GQM={};let GQP=null;const gateMult=async g=>{if(!GQP)GQP=fjson('https://api.gateio.ws/api/v4/futures/usdt/contracts').then(cs=>{for(const c of cs)GQM[c.name]=+c.quanto_multiplier||1}).catch(()=>{GQP=null});await GQP;return GQM[g]};
/* 같은 탭 안 페이지끼리 공유하는 캐시(sessionStorage) + 이 페이지 메모리. 지난 봉은 안 바뀌니 새 시간분만 더 받음 */
const MEMC=new Map();
const cGet=k=>{if(MEMC.has(k))return MEMC.get(k);try{const v=JSON.parse(sessionStorage.getItem('odc:'+k)||'null');if(v)MEMC.set(k,v);return v}catch(e){return null}};
const cPut=(k,v)=>{MEMC.set(k,v);try{sessionStorage.setItem('odc:'+k,JSON.stringify(v))}catch(e){try{for(const x of Object.keys(sessionStorage))if(x.startsWith('odc:'))sessionStorage.removeItem(x);sessionStorage.setItem('odc:'+k,JSON.stringify(v))}catch(e2){}}};
async function memo(k,ttl,fn){const c=cGet(k);if(c&&Date.now()-c.at<ttl)return c.v;const v=await fn();cPut(k,{at:Date.now(),v});return v}
/* 바이낸스 선물 종목 목록(od-bin-syms, 6시간마다 새로): 없는 코인은 요청하지 않고 바로 다른 곳으로.
   새 목록을 못 받으면 지난 목록을 써요. 막힌 것을 '바이낸스에 없는 코인'이라고 말하지 않으려고. 목록이 아예 없으면 null */
let BSET=null,BSP=null;
async function binSet(){if(!BSET){const c=LS.get('od-bin-syms',null);if(c&&Array.isArray(c.a)&&c.a.length>100)BSET={t:c.t,s:new Set(c.a)}}
  if(BSET&&Date.now()-BSET.t<6*3600e3)return BSET.s;if(BSP)return BSP;
  BSP=(async()=>{try{const a=(await fjson('https://fapi.binance.com/fapi/v1/ticker/price')).map(x=>x.symbol);BSET={t:Date.now(),s:new Set(a)};LS.set('od-bin-syms',{t:BSET.t,a})}catch(e){}finally{BSP=null}return BSET?BSET.s:null})();return BSP}
const noBin=()=>Object.assign(new Error('바이낸스 없음'),{none:true});
/* 코인 이름 → 바이낸스 선물 이름: 다른 이름, 1000개 묶음 계약(1000BONK 등)까지 찾음. 없으면 '', 목록을 못 받았으면 null */
async function binFind(base){const S=await binSet();return S?[BIN_ALIAS[base+'USDT'],base+'USDT','1000'+base+'USDT','1000000'+base+'USDT'].find(s=>s&&S.has(s))||'':null}
async function flowRaw(sym,lo,to,prev,oiGiven){const H=3600e3,bs=binSym(sym);
  {const BS=await binSet();if(BS&&BS.size>100&&!BS.has(bs))throw noBin()}
  const K=prev?prev.K.filter(k=>k[0]<lo):[];for(let s=lo;s<to;){const lim=Math.min(1500,Math.ceil((to-s)/H)+2);/* 필요한 만큼만: 개수가 요청 무게를 정해요 (1500개는 10, 99개까지는 1) */
    const r=await fjson(`https://fapi.binance.com/fapi/v1/klines?symbol=${bs}&interval=1h&startTime=${s}&endTime=${to}&limit=${lim}`);if(!r.length)break;for(const k of r)K.push([k[0],+k[1],+k[2],+k[3],+k[4],+k[7],+k[10]]);const nx=r.at(-1)[0]+H;if(r.length<lim||nx<=s)break;s=nx}
  if(K.length<2)throw noBin();
  const OI=new Map(prev?prev.OI:[]),LR=new Map(prev?prev.LR:[]),OB=new Map(prev?prev.OB||[]:[]);if(oiGiven)for(const [t,v] of oiGiven)OI.set(+t,+v);
  const page=async(url,lim,put)=>{for(let e=to;;){const d=await fjson(url+`&startTime=${lo}&endTime=${Math.floor(e)}&limit=${lim}`);const l=d.result?.list||[];if(!l.length)break;let mn=Infinity;for(const x of l){put(x);mn=Math.min(mn,+x.timestamp)}if(l.length<lim||mn<=lo)break;e=mn-1}};
  await Promise.all([oiGiven?0:page(`https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${sym}&intervalTime=1h`,200,x=>OI.set(+x.timestamp,+x.openInterest)).catch(()=>{}),
    page(`https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${sym}&period=1h`,500,x=>LR.set(+x.timestamp,+x.sellRatio?+x.buyRatio/+x.sellRatio:1)).catch(()=>{}),
    /* 바이낸스 미결제약정(달러)도 더함. 바이낸스는 최근 30일까지만 줘서 짧은 기간에만 */
    !oiGiven&&to-lo<=29*24*H?fjson(`https://fapi.binance.com/futures/data/openInterestHist?symbol=${bs}&period=1h&startTime=${lo}&limit=500`).then(r=>{if(Array.isArray(r))for(const x of r)OB.set(+x.timestamp,+x.sumOpenInterestValue)}).catch(e=>{/* 막혔으면 반쪽 합계를 만들지 않고 나중에 다시 */if(e&&e.binBlock)throw e}):0]);
  return{K,OI:[...OI.entries()],LR:[...LR.entries()],OB:[...OB.entries()]}}
function flowRows(raw,from,scale){const H=3600e3,OI=new Map(raw.OI),LR=new Map(raw.LR),OB=new Map(raw.OB||[]);let po=null,pl=1,pb=null;const st=[],cs=[];
  /* 바이낸스 값이 기간 처음부터 있을 때만 합산(중간에 생기면 가짜 증가로 보임) */const t0=raw.K.find(k=>k[0]>=from)?.[0],useB=OB.size>0&&t0!=null&&[...OB.keys()].some(t=>t<=t0+H);
  for(const k of raw.K){const [t,o,h,l,c,qv,tbq]=k,mp=c/scale;const oi=OI.get(t+H)??OI.get(t)??po;if(oi!=null)po=oi;const lr=LR.get(t+H)??LR.get(t)??pl;pl=lr;const ob=useB?(OB.get(t+H)??OB.get(t)??pb):null;if(ob!=null)pb=ob;if(t<from)continue;
    /* 크기 × 가격 = 실제 체결 금액이 되도록 금액 ÷ 종가로 둠 */
    st.push({time:t/1000,oi_qty:po,open_interest_usd:(po!=null?po*c:0)+(useB&&pb!=null?pb:0),lsr_account:lr,mark_price:mp,long_taker_size:mp?tbq/mp:0,short_taker_size:mp?(qv-tbq)/mp:0,buy_usd:tbq,sell_usd:qv-tbq});cs.push({t:t/1000,o:o/scale,h:h/scale,l:l/scale,c:mp})}
  const oi=raw.OI.filter(x=>x[0]>=from-H).sort((a,b)=>a[0]-b[0]);return{st,cs,oi,mult:1,src:'binance',oiN:raw.OI.length,lrN:raw.LR.length,obN:useB?OB.size:0}}
/* 바이낸스 선물에 없는 코인(why 'none')이거나 연결이 안 될 때(why 'net')만 Gate.io 값. 요청을 막은 동안(binBlock)은 Gate로 바꾸지 않고 그대로 알려요.
   wait: 목록을 훑는 화면용. 풀릴 때까지 기다렸다가 이어서 받아요 */
async function flowStats(o){if(o.wait)return binTry(()=>flowStats({...o,wait:0}));const H=3600e3,{sym,scale=1}=o,base=o.base||symBase(sym);const to=o.to||Date.now(),from=Math.floor((o.from||to-(o.hours||48)*H)/H)*H;
  try{
    if(o.from){/* 긴 기간(신호 검증)은 캐시 없이: 바깥에서 따로 저장 */const raw=await flowRaw(sym,from,to,null,Array.isArray(o.oi)?o.oi:null);return flowRows(raw,from,scale)}
    const key='fs:'+sym,c=cGet(key),now=Date.now();let raw;
    if(c&&c.from<=from&&now-c.at<60e3)raw=c.raw;
    else if(c&&c.from<=from&&now-c.at<6*H){const last=c.raw.K.at(-1)[0];raw=await flowRaw(sym,last-2*H,to,c.raw);raw.K=raw.K.filter(k=>k[0]>=c.from);cPut(key,{at:now,from:c.from,raw})}
    else{raw=await flowRaw(sym,from,to,null);cPut(key,{at:now,from,raw})}
    return flowRows(raw,from,scale)}
  catch(e){if(o.noGate||e&&e.binBlock)throw e;const why=e&&(e.none||e.status===400)?'none':'net',g=base+'_USDT',m=await gateMult(g);if(m==null)throw new Error('바이낸스·Gate 모두 없음');const lim=Math.min(1000,Math.ceil((to-from)/H)+1);
    const [st,cs]=await Promise.all([fjson(`https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=${g}&interval=1h&limit=${lim}`),fjson(`https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${g}&interval=1h&limit=${lim}`)]);
    return{st,cs:cs.map(x=>({t:+x.t,o:+x.o,h:+x.h,l:+x.l,c:+x.c})),oi:null,mult:m,src:'gate',why}}}
/* 청산 기록: OKX 공개 API가 최근 약 24시간 청산 주문을 줌(바이낸스·바이비트는 실시간 웹소켓만). 시간별로 묶어 돌려줌 */
let OKQ=0;const okPace=async()=>{const t=Math.max(Date.now(),OKQ);OKQ=t+120;const w=t-Date.now();if(w>0)await new Promise(r=>setTimeout(r,w))};
const okxCt=()=>memo('okx-ct',3600e3,async()=>{const d=await fjson('https://www.okx.com/api/v5/public/instruments?instType=SWAP');const m={};for(const i of d.data||[])if(i.settleCcy==='USDT'&&i.ctType==='linear')m[i.instFamily]=+i.ctVal;return m});
async function okxLiq(base,hours=24,maxCalls=8){return memo('okl:'+base+':'+hours,5*60e3,async()=>{const fam=symBase(base)+'-USDT',ct=(await okxCt())[fam];if(!ct)return null;
  const H=3600e3,now=Date.now(),lo=now-hours*H,B=new Map(),EV=[];let after=null,oldest=now,calls=0,full=false;
  for(;calls<maxCalls;calls++){await okPace();const d=await fjson(`https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&state=filled&instFamily=${fam}&limit=100${after?'&after='+after:''}`);
    const det=(d.data||[]).flatMap(x=>x.details||[]);if(!det.length){full=true;break}let mn=Infinity;
    for(const x of det){const t=+x.ts;mn=Math.min(mn,t);if(t<lo)continue;const h=Math.floor(t/H)*H,u=+x.sz*ct*+x.bkPx,b=B.get(h)||{t:h,L:0,S:0},sh=x.posSide==='short';if(sh)b.S+=u;else b.L+=u;B.set(h,b);EV.push([t,sh?0:u,sh?u:0])}
    oldest=mn;after=mn;if(mn<lo){full=true;break}}
  const from=Math.max(lo,oldest);return{rows:[...B.values()].sort((a,b)=>a.t-b.t),ev:EV,from,to:now,hours:(now-from)/H,full}})}
/* 실전 기록: 사이트에 뜬 신호를 그때 가격과 함께 저장하고, 1·3·7일 뒤 결과를 Bybit 1시간 봉으로 채움 */
const SLK='od-siglog';const slGet=()=>{try{return JSON.parse(localStorage.getItem(SLK)||'[]').filter(x=>!isStable(x.sym||x.base||''))}catch(e){return[]}};const slSet=L=>{try{localStorage.setItem(SLK,JSON.stringify(L.slice(-CAP[SLK])))}catch(e){}};
function sigLogAdd(e){/* e: {kind, base, sym, p, why, dir?, tp?, sl?} 같은 종류·코인은 24시간에 한 번만 */if(isStable(e.sym||e.base||""))return;const L=slGet(),now=Date.now();
  if(L.some(x=>x.kind===e.kind&&x.base===e.base&&now-x.at<24*3600e3))return false;L.push({...e,at:now,id:now.toString(36)+Math.random().toString(36).slice(2,6)});slSet(L);return true}

/* ---- 기록 저절로 저장: 깃허브 ----
   GitHub 토큰(gist 권한)이 있으면 한 시간에 한 번 비밀 gist 하나와 합쳐요. 양쪽에 있는 것을 모두 남겨서, 기기를 바꾸거나 사이트 데이터를 지워도 토큰만 다시 넣으면 돌아와요. gist는 고칠 때마다 옛 모습도 남겨 둬요.
   onchaindesk-siglog.json   실전 기록 {v, clr, L}. 같은 신호(id)는 결과가 더 채워진 쪽. '기록 지우기'를 누른 시각(clr) 이전 신호는 모든 기기에서 지워짐
   onchaindesk-records.json  후보 기록, 새 데이터 조건, 빠짐없는 기간, 과매도 반등, 상장 되돌림 {v, keys}. 이 기기에는 CAP건까지, 여기에는 2만 건까지 둬요
   비밀 gist는 주소를 아는 사람이면 볼 수 있어요. 그래서 매매 일지, 지갑, 알림선, 설정은 여기 넣지 않아요 (전부는 내 워커에, 일지는 일지 페이지가 암호로 잠가서) ---- */
const SIGF='onchaindesk-siglog.json',RECF='onchaindesk-records.json',GREC=['od-cand-clr','od-cand-log','od-cand-xlog','od-cand-cov','od-os-log','od-ul-log','od-rb-log'];
function slMerge(a,b,clr){const score=e=>Object.keys(e).length+(e.done?50:0),M=new Map();for(const e of [...(a||[]),...(b||[])]){if(!e||!e.id||e.at<clr)continue;const o=M.get(e.id);if(!o||score(e)>score(o))M.set(e.id,e)}return[...M.values()].sort((x,y)=>x.at-y.at).slice(-CAP[SLK])}
const ghErr=e=>{const m=e&&e.message||String(e),c=+(/^GitHub (\d+)/.exec(m)||[])[1];return e instanceof SyntaxError?'깃허브에 있는 기록 파일을 읽지 못했어요. 덮어쓰지 않으려고 멈췄어요':c===401?'토큰이 만료됐거나 맞지 않아요':c===403||c===404?'토큰에 gist 권한이 없어요':c?'깃허브가 잠시 답하지 않아요 ('+c+')':e instanceof TypeError?'인터넷이나 깃허브에 연결이 안 돼요':m};
let recP=null;const sigSync=()=>recP||(recP=sigSync0().then(r=>{if(!r.skip)LS.set('od-rec-st',{t:Date.now()});return r},e=>{LS.set('od-rec-st',{t:LS.get('od-rec-st',{}).t,e:ghErr(e),at:Date.now()});throw e}).finally(()=>{recP=null;bkPaint()}));
async function sigSync0(){const tok=localStorage.getItem('od-gh-token');if(!tok)return{skip:'토큰 없음'};
  const gh=async(path,opt={})=>{const r=await fetch('https://api.github.com'+path,{cache:'no-store',...opt,headers:{Authorization:'Bearer '+tok,Accept:'application/vnd.github+json',...(opt.body?{'Content-Type':'application/json'}:{})}});if(!r.ok)throw new Error('GitHub '+r.status);return r.json()};
  let id=localStorage.getItem('od-sig-gist'),F={};
  if(!id){for(let p=1;p<=5&&!id;p++){const l=await gh(`/gists?per_page=100&page=${p}`);const g=l.find(x=>x.files&&(x.files[SIGF]||x.files[RECF]));if(g)id=g.id;if(l.length<100)break}}
  if(id){try{F=(await gh('/gists/'+id)).files}catch(e){if(/404/.test(e.message))id=null;else throw e}}
  /* 1MB가 넘는 파일은 앞부분만 오니 따로 받아요 */
  const text=async f=>!f?'':f.truncated?(await fetch(f.raw_url)).text():f.content,[s0,r0]=await Promise.all([text(F[SIGF]),text(F[RECF])]),S=s0?JSON.parse(s0):{clr:0,L:[]},R=r0&&JSON.parse(r0).keys||{};
  /* 여기서 이 기기에 저장할 때까지는 기다리는 곳이 없어야 해요. 그 사이에 적힌 기록을 덮지 않으려고요 */
  const clr=Math.max(+localStorage.getItem('od-siglog-clr')||0,+S.clr||0),L=slMerge(S.L,slGet(),clr);slSet(L);localStorage.setItem('od-siglog-clr',String(clr));
  const K={};let ch=false;for(const k of GREC){const a=R[k],b=LS.get(k,null);if(a==null&&b==null)continue;let v=a==null?b:b==null?a:MERGE[k](a,b,2e4);const c=K['od-cand-clr']?.t||0;
    if(c&&k==='od-cand-log')v=v.filter(x=>x.t>=c);if(c&&k==='od-cand-cov')v={...v,a:Math.max(v.a,c)};
    K[k]=v;const mine=CAP[k]?v.slice(0,CAP[k]):v;if(JSON.stringify(mine)!==JSON.stringify(b)){LS.set(k,mine);ch=true}}
  if(ch)dispatchEvent(new Event('od-rec'));
  const files={},s1=JSON.stringify({v:1,clr,L}),r1=JSON.stringify({v:1,keys:K});if(s1!==s0)files[SIGF]={content:s1};if(r1!==r0)files[RECF]={content:r1};
  if(!id)id=(await gh('/gists',{method:'POST',body:JSON.stringify({description:'OnchainDesk 기록',public:false,files})})).id;else if(Object.keys(files).length)await gh('/gists/'+id,{method:'PATCH',body:JSON.stringify({files})});
  localStorage.setItem('od-sig-gist',id);localStorage.setItem('od-siglog-sync',String(Date.now()));return{n:L.length}}
async function sigLogFill(max=12){const L=slGet(),now=Date.now(),H=3600e3,D=24*H;let n=0;
  for(const e of L){if(e.done||now-e.at<D||n>=max)continue;const need=[1,3,7].filter(d=>now-e.at>=d*D&&e['r'+d]==null);if(!need.length&&!(now-e.at>=7*D&&e.hi==null))continue;n++;
    try{const st=Math.floor(e.at/H)*H,en=Math.min(now,st+7*D+H);const r=await fjson(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${e.sym}&interval=60&start=${st}&end=${en}&limit=200`);
      const K=(r.result?.list||[]).map(a=>[+a[0],+a[2],+a[3],+a[4]]).sort((a,b)=>a[0]-b[0]);if(!K.length)continue;
      for(const d of [1,3,7]){if(now-e.at<d*D)continue;const k=K.find(x=>x[0]>=st+d*D-H)||null;if(k)e['r'+d]=(k[3]/e.p-1)*100}
      const W=K.filter(x=>x[0]<=st+7*D);let hi=-Infinity,lo=Infinity,fu=null,fd=null;for(const x of W){if(x[1]>hi)hi=x[1];if(x[2]<lo)lo=x[2];if(fu==null&&x[1]>=e.p*1.1)fu=x[0];if(fd==null&&x[2]<=e.p*.9)fd=x[0]}
      e.mu=(hi/e.p-1)*100;e.md=(lo/e.p-1)*100;e.first10=fu&&(!fd||fu<fd)?'up':fd&&(!fu||fd<fu)?'dn':null;
      if(e.dir&&e.tp){const L1=e.dir==='L',tpP=e.p*(1+(L1?e.tp:-e.tp)/100),slP=e.p*(1+(L1?-e.sl:e.sl)/100);let res=null;for(const x of W){const hs=L1?x[2]<=slP:x[1]>=slP,ht=L1?x[1]>=tpP:x[2]<=tpP;if(hs){res=-e.sl;break}if(ht){res=e.tp;break}}e.res=res}
      if(now-e.at>=7*D+H){e.hi=hi;e.done=true}}catch(err){}}
  /* 받는 동안 다른 탭이 적은 신호를 덮지 않게, 저장된 것을 다시 읽어 결과만 넣어요 */
  if(n){const M=new Map(L.map(x=>[x.id,x]));slSet(slGet().map(x=>({...x,...M.get(x.id)})))}return L}
const SRCN={binance:'바이낸스 선물 체결 + 바이비트 미결제약정·계정 비율',gate:'Gate.io (바이낸스 선물에 없는 코인)',net:'Gate.io (바이낸스에 연결이 안 돼서 대신)'};
/* 평단 나눠 보기: 바이낸스 선물 공개 통계 + 체결 샘플. 모두 추정치 */
async function bget(u){for(let n=0;n<3;n++){try{const r=await binTry(()=>tfetch(u));if(r.ok)return r.json();if(r.status===400)return null}catch(e){if(e&&e.binBlock)return null}await new Promise(r=>setTimeout(r,1500*(n+1)))}return null}
/* 10분 저장. 못 받은 결과(null)는 저장하지 않고, 바이낸스 선물에 없는 코인은 묻지 않음 */
async function costBasis(sym,scale=1){const S=await binSet(),k='cb:'+sym+':'+scale,c=cGet(k);if(c&&c.v&&Date.now()-c.at<10*60e3)return c.v;if(S&&!S.has(binSym(sym)))return null;const v=await costBasis0(sym,scale);if(v)cPut(k,{at:Date.now(),v});return v}
async function costBasis0(sym,scale=1){sym=binSym(sym);const F='https://fapi.binance.com/futures/data/',q=`?symbol=${sym}&period=1h&limit=168`;
  const [oi,tp,ga,tk]=await Promise.all(['openInterestHist','topLongShortPositionRatio','globalLongShortAccountRatio','takerlongshortRatio'].map(e=>bget(F+e+q)));
  if(!Array.isArray(oi)||oi.length<24)return null;
  const px=new Map(oi.map(a=>[+a.timestamp,{q:+a.sumOpenInterest,p:+a.sumOpenInterestValue/+a.sumOpenInterest}]));
  /* 비율(롱 쪽 비중)이 '보유 물량'일 때: 롱·숏 물량 = 미결제약정 × 비중. 7일 동안 물량이 늘어난 시간마다 그 시간 가격으로 가중평균 (새로 들어온 물량의 평균가) */
  const stock=R=>{if(!Array.isArray(R)||R.length<24)return null;const A=[0,0],B=[0,0];let pv=null,f0=null;
    for(const a of R.slice().sort((x,y)=>x.timestamp-y.timestamp)){const o=px.get(+a.timestamp);if(!o||!o.p)continue;const l=o.q*+a.longAccount,s=o.q*+a.shortAccount;
      if(pv){const dl=l-pv.l,ds=s-pv.s;if(dl>0){A[0]+=dl*o.p;A[1]+=dl}if(ds>0){B[0]+=ds*o.p;B[1]+=ds}}else f0={l,s};pv={l,s,r:+a.longAccount}}
    return pv?{L:A[1]?A[0]/A[1]/scale:null,S:B[1]?B[0]/B[1]/scale:null,Lch:f0.l?(pv.l/f0.l-1)*100:null,Sch:f0.s?(pv.s/f0.s-1)*100:null,lr:pv.r}:null};
  /* 시장가 체결 비율은 '흐름'이라, 미결제약정이 늘어난 시간에만 매수 비중만큼 롱·나머지 숏으로 나눔 */
  const flow=R=>{if(!Array.isArray(R)||R.length<24)return null;const m=new Map(R.map(a=>[+a.timestamp,+a.buyVol/((+a.buyVol)+(+a.sellVol)||1)]));let L=0,Lw=0,S=0,Sw=0,pq=null;
    for(const [t,o] of [...px.entries()].sort((x,y)=>x[0]-y[0])){if(pq!=null){const d=o.q-pq,sh=m.get(t);if(d>0&&sh!=null){L+=d*sh*o.p;Lw+=d*sh;S+=d*(1-sh)*o.p;Sw+=d*(1-sh)}}pq=o.q}
    return{L:Lw?L/Lw/scale:null,S:Sw?S/Sw/scale:null,lr:Lw+Sw?Lw/(Lw+Sw):null}};
  const last=oi.at(-1);return{big:stock(tp),acct:stock(ga),all:flow(tk),oiUsd:+last.sumOpenInterestValue,from:+oi[0].timestamp,to:+last.timestamp}}
/* 체결 크기별 평단: 현물은 7일, 선물은 최근 47시간(바이낸스 선물 체결 조회가 2일까지만 됨)을 win개 구간으로 나눠 구간 시작부터 체결 1000건씩 샘플 → 큰 체결(≥big$)·작은 체결(<small$)의 시장가 매수/매도 평균가 */
async function sizeBasis(sym,spot,scale=1,win=28,big=5e4,small=1e3,prog){sym=binSym(sym);const H=3600e3,now=Date.now(),out={};let done=0;
  for(const [k,base,sc,span] of [['fut',`https://fapi.binance.com/fapi/v1/aggTrades?symbol=${sym}`,scale,47],['spot',spot?`https://api.binance.com/api/v3/aggTrades?symbol=${spot}`:null,1,168]]){
    if(!base){out[k]=null;done+=win;continue}const acc={bB:[0,0,0],bS:[0,0,0],sB:[0,0,0],sS:[0,0,0],tot:0,n:0,ok:0};
    const ts=Array.from({length:win},(_,i)=>now-(i+1)*(span/win)*H);let i=0,dead=false;
    await Promise.all([0,1,2].map(async()=>{while(i<ts.length&&!dead){const t=Math.floor(ts[i++]);const d=await bget(`${base}&startTime=${t}&endTime=${t+H-1}&limit=1000`);done++;prog&&prog(done,win*2);
      if(d===null&&acc.ok===0&&i>=3){dead=true;break}if(!Array.isArray(d))continue;acc.ok++;
      for(const x of d){const p=+x.p/sc,v=+x.p*+x.q;if(!p||!v)continue;acc.tot+=v;acc.n++;const buy=!x.m,b=v>=big?(buy?acc.bB:acc.bS):v<small?(buy?acc.sB:acc.sS):null;if(b){b[0]+=v;b[1]+=v/p;b[2]++}}}}));
    const f=a=>a[2]?{p:a[0]/a[1],v:a[0],n:a[2]}:null;out[k]=acc.ok?{bB:f(acc.bB),bS:f(acc.bS),sB:f(acc.sB),sS:f(acc.sS),tot:acc.tot,n:acc.n,ok:acc.ok,win,span}:null}
  return out}
/* 폰처럼 마우스가 없는 화면: title 설명을 눌러서 보기 */
(()=>{let box=null,tm=0;const hide=()=>{if(box){box.remove();box=null}clearTimeout(tm)};
document.addEventListener('click',e=>{const was=box;hide();if(!matchMedia('(hover:none)').matches)return;let el=e.target.closest&&e.target.closest('[title]');if(!el&&e.target.closest){const d=e.target.closest('.pt td[data-l]');el=d&&d.closest('table').tHead?.rows[0].cells[d.cellIndex]}if(!el||!el.title||el.matches('a,button,input,select,textarea,summary,label,iframe,svg')||e.target.closest('a,button,input,select,summary,label')&&!el.matches('.tg'))return;
  e.preventDefault();e.stopPropagation();box=document.createElement('div');box.className='od-tip';box.setAttribute('role','status');box.textContent=el.title;document.body.appendChild(box);tm=setTimeout(hide,9000)},true);
addEventListener('scroll',hide,{passive:true})})();
window.OD={loadLWC,FUND,fx:fxNow,isPhone,isNarrow,cgCirc,uBoth,uFar,uShare,uEv,listTick,buScan,listTag,ulOpen,ulMerge,phOn,phTag,ulRisk,ulGet,ULN,flowFile,flowGet,flowLast,flowOf,flowOn,flowAt,flowDay,flowX,flowOdds,flowTxt,flowTag,workerMod,noteState,binWait,binTry,binFind,binUsed,chartUrl,chartFor,CHARTTIP,phState,CHART_NAV,CHART_LOC,chartT,upbitAll,upbitAny,upbitSlot,upbitHold,upbCache,workerHealth,WORKER_V,phPaint,chartNav,XRULE,XTR,XTRD,xRules,xLog,netCheck,binBlock,navCoin,studySum,LEAD,leadOf,leadTag,candTrade,hotShort,errKo,setupSt,setupNow,setupTxt,setupAt,studyNow,regimeLast,REGNM,candScan,candLast,candLog,candFill,candGap,candCov,candPatch,SETUP,circMap,circIds,setupCalc,autoRead,readHTML,readLines,readRow,unlockIndex,unlockSave,unlockGet,unlockBig,unlockTxt,unlockTag,unlockRefresh,uPct,uUsd,uIn,EVM,rpcAt,evmRpc,evmHead,evmLogs,evmMiss,CAP,recNote,sigLog:{add:sigLogAdd,get:slGet,fill:sigLogFill,set:slSet,sync:sigSync},isStable,binSet,okxLiq,memo,symScale,symBase,binSym,byPace,flowStats,fjson,tfetch,NETMSG,SRCN,costBasis,sizeBasis,btSeries,allMask,ALLN,PUMP,getLines,lineAdd,lineDel,lineSync,workerCfg,workerPut,sigP,sigSave,sigCond,sigText,SIG_DEF,coinIcon,setIcon,picker,toast,notify,favs,isFav,toggleFav,coinLinks,setTheme,loadTypes,kindOf,KINDS,openChart,mountChart,volumeProfile};
})();
