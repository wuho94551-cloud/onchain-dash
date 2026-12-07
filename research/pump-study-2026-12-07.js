/* 급등 전후 전략 연구 (2026-12-07)
   study.html의 "2026-12-07 시험" 표 네 개를 만든 계산 코드예요. 사이트가 불러오는 파일이 아니고, 다시 계산해 볼 때만 써요.

   쓰는 법 (사이트 화면을 열고 개발자 도구 콘솔에서)
   1) 연구 화면(study.html)에서 기간 365일로 '점검하기'를 한 번 돌려 1시간 봉 캐시(od-study-v1)를 채운다.
   2) 이 파일을 불러온다:  (0,eval)(await (await fetch('./research/pump-study-2026-12-07.js')).text())
   3) await RS.run()
      캐시 읽기 → 펀딩비 받기(처음 한 번, Bybit 요청 약 5,700번에 10분쯤) → 계산(1~2분) → 표에 들어간 값(JSON)
   표의 값은 2026-12-06 23:00(UTC)까지의 데이터로 계산한 거라, 나중에 다시 돌리면 기간이 달라져 숫자도 조금 달라져요.

   데이터
   - 가격·거래대금: Bybit USDT 무기한 1시간 봉 (캐시의 K: [시각, 시가, 고가, 저가, 종가, 거래대금])
   - 미결제약정: Bybit 4시간 (O, 최근 160일) · 펀딩비: Bybit 실제 정산 기록 (od-study-fund-v1)
   - 시장가 순매수(CVD): Binance 선물(B)·현물(S) 1시간 봉의 [시각, 거래대금, 시장가 매수 대금]

   정의
   - 급등 신호(RS.EV): 24시간 +5%↑와 24시간 거래대금이 그 앞 7일 하루 평균의 5배↑가 처음 함께 선 1시간 봉. 같은 코인은 72시간에 한 번.
   - 큰 급등(RS.EV20): 같은 식으로 24시간 +20%↑에 처음 닿은 봉.
   - 주도(ld): 신호 직전 24시간 Binance 현물 순매수가 현물 거래대금의 +2%↑이고 선물 순매수보다 크면 spot,
     아니면 선물 순매수가 선물 거래대금의 +2%↑면 fut, 음수면 futNeg, 그 사이는 mix, Binance 선물에 없으면 na.
   - 거래 틀(RS.TL): 방향|진입|손절|익절|보유시간. 숏 진입 now(신호 종가)·pk10/pk5(신호 뒤 48시간 안에 고점보다 10%/5% 낮게 닫힌 첫 종가)·
     d24(24시간 뒤 종가)·lo3(직전 3시간 저점 이탈), 롱 진입 now·dip10/dip5(신호가보다 10%/5% 낮은 지정가)·h24(24시간 뒤 종가가 신호가 이상)·
     brk(5% 넘게 눌렸다가 고점을 종가로 다시 넘을 때).
   - 비용: 왕복 0.15%. 손절·익절은 그 가격(봉이 그 가격을 건너뛰어 열리면 시가)에 체결, 같은 봉에서 둘 다 닿으면 손절로 침.
   - 앞 기간 = 2026-08-01(UTC) 전, 뒤 기간 = 그 뒤 (RS.SPLIT).

   검산 (2026-12-07에 한 것)
   - 펀딩비 캐시와 Bybit 원본 대조(BTC·SOL 각 200건 일치), 가장 큰 펀딩비 손실 1건(ARK) 원본과 일치
   - 연구 화면의 기존 숫자(735건, 승률 60%, +1.34%) 재현, 표본 거래 4건을 원본 1시간 봉으로 따로 계산해 일치 */
window.RS=window.RS||{};
(function(){
const RS=window.RS,H=3600e3,D=24*H;RS.H=H;
/* 캐시에 있는 종목과 시작 시각 */
RS.init=async function(){const c=await caches.open('od-study-v1');
  RS.syms=(await c.keys()).map(k=>decodeURIComponent(k.url.split('/').pop())).sort();
  const b=await (await c.match('https://study.local/BTCUSDT')).json();RS.FROM=b.K[0][0];return RS.syms.length};
/* 펀딩비 기록 받기: 종목마다 200건씩 과거로 넘기며 받아 캐시에 저장. o.syms=일부 종목만, o.force=있어도 다시 받기, o.dry=저장하지 않고 돌려주기 */
RS.fundGet=async function(o={}){const fc=await caches.open('od-study-fund-v1'),from=RS.FROM-2*D,to=Date.now(),out={};RS.fund={st:'run',done:0,req:0,err:[]};
  for(const sym of (o.syms||RS.syms)){try{
      if(!o.force&&!o.dry&&await fc.match('https://study.local/F/'+sym)){RS.fund.done++;continue}
      const M=new Map();let end=to;
      for(let g=0;g<400;g++){const j=await (await fetch(`https://api.bybit.com/v5/market/funding/history?category=linear&symbol=${sym}&limit=200&endTime=${end}`)).json();RS.fund.req++;
        if(j.retCode!==0)throw new Error(j.retMsg);const L=(j.result&&j.result.list)||[];if(!L.length)break;
        let mn=Infinity;for(const r of L){const t=+r.fundingRateTimestamp;M.set(t,+r.fundingRate);if(t<mn)mn=t}
        if(L.length<200||mn<=from)break;end=mn-1;await new Promise(r=>setTimeout(r,60))}
      const F=[...M.entries()].filter(x=>x[0]>=from).sort((a,b)=>a[0]-b[0]);
      if(o.dry)out[sym]=F;else await fc.put('https://study.local/F/'+sym,new Response(JSON.stringify({sym,to,F}),{headers:{'content-type':'application/json'}}));
    }catch(e){RS.fund.err.push(sym+':'+e.message)}
    RS.fund.done++}
  RS.fund.st='done';return o.dry?out:RS.fund};
/* 처음부터 끝까지 */
RS.run=async function(){await RS.init();await RS.fundGet();await RS.build();RS.prep();return RS.tables()};
})();

/* ===== 본문: 사건·날마다 표·거래 틀 계산과 집계 도구 ===== */
(function(){
const RS=window.RS,H=3600e3,D=24*H;
RS.SPLIT=Date.UTC(2026,7,1);RS.FROMS=Date.UTC(2025,11,6,23);
RS.PC=['coin','g','day','r1','r3','r7','r30','vr','tv1','tv30','comp','rvr','rv30','pos30','pos48','dd90','oi7','oi1','scv7','fcv7','scv1','fcv1','fcv4','f8','f24','f72','f7d','np30','dsp','inPump','age','breg','f1','f3','f7','b1','b3','b7','mfe7','mae7','pm1','pm3','pm7','bp7','L1','L1b','L1f','L1w','fd7','fd3','fd1','hasB','PX','PXf','PXb','PXh','PS','PSf','PSb','PSw'];
/* 거래 틀 격자: 방향|진입|손절|익절|보유시간 */
RS.TL=[];
for(const en of ['now','pk10','pk5','d24','lo3'])for(const sl of [.15,.3,9])for(const tp of [0,.1,.2])for(const hold of [24,48,72,168])RS.TL.push({id:`S|${en}|${sl}|${tp}|${hold}`,d:-1,en,sl,tp,hold});
for(const en of ['now','dip10','dip5','h24','brk'])for(const sl of [.05,.1,.15])for(const tp of [0,.2,.5])for(const hold of [24,48,72,168])RS.TL.push({id:`L|${en}|${sl}|${tp}|${hold}`,d:1,en,sl,tp,hold});
RS.TI={};RS.TL.forEach((t,i)=>RS.TI[t.id]=i);
RS.build=async function(){
  RS.b={st:'run',done:0,n:RS.syms.length,gap:0,gapC:0,err:[],noF:0,skip:0};
  const c=await caches.open('od-study-v1'),fc=await caches.open('od-study-fund-v1');
  const get=async s=>{const r=await c.match('https://study.local/'+s);return r?await r.json():null};
  const getF=async s=>{const r=await fc.match('https://study.local/F/'+s);return r?((await r.json()).F||[]):[]};
  const b=await get('BTCUSDT');const T0=b.K[0][0],NB=b.K.length;RS.T0=T0;RS.NB=NB;
  const btc=new Float64Array(NB);for(let i=0;i<NB;i++){if(b.K[i][0]!==T0+i*H)throw new Error('BTC gap');btc[i]=b.K[i][4]}RS.btc=btc;
  const bret=(a,z)=>a>=0&&z>=0&&a<NB&&z<NB?btc[z]/btc[a]-1:NaN;
  const breg=g=>{if(g<0||g>=NB)return NaN;const d0=g-(((T0+(g+1)*H)%D)/H);return d0-720>=0?btc[d0]/btc[d0-720]-1:NaN};
  const EV=[],EVS=[],EV20=[],P={n:0,cap:240000,c:{}};for(const k of RS.PC)P.c[k]=new Float32Array(P.cap).fill(NaN);
  RS.P=P;RS.EV=EV;RS.EVS=EVS;RS.EV20=EV20;RS.byDay=null;
  for(let ci=0;ci<RS.syms.length;ci++){const sym=RS.syms[ci];try{
      const x=await get(sym);if(x&&x.K&&x.K.length>=24*40){const F=await getF(sym);if(!F.length)RS.b.noF++;proc(ci,sym,x,F)}else RS.b.skip++
    }catch(e){RS.b.err.push(sym+':'+e.message)}
    RS.b.done++}
  RS.b.st='done';

  function proc(ci,sym,x,F){
    const K0=x.K,t0=K0[0][0],n=Math.round((K0[K0.length-1][0]-t0)/H)+1,g0=Math.round((t0-T0)/H);
    const op=new Float64Array(n),hi=new Float64Array(n),lo=new Float64Array(n),cl=new Float64Array(n),tv=new Float64Array(n);
    {let j=0,last=K0[0][4],g=0;for(let i=0;i<n;i++){const t=t0+i*H;while(j<K0.length&&K0[j][0]<t)j++;if(j<K0.length&&K0[j][0]===t){const k=K0[j++];op[i]=k[1];hi[i]=k[2];lo[i]=k[3];cl[i]=k[4];tv[i]=k[5];last=k[4]}else{op[i]=hi[i]=lo[i]=cl[i]=last;tv[i]=0;g++}}if(g){RS.b.gap+=g;RS.b.gapC++}}
    const dense=A=>{const q=new Float64Array(n),nt=new Float64Array(n),h=new Uint8Array(n);for(const r of (A||[])){const i=(r[0]-t0)/H;if(i>=0&&i<n&&Number.isInteger(i)){q[i]=r[1];nt[i]=2*r[2]-r[1];h[i]=1}}
      const cq=new Float64Array(n+1),cn=new Float64Array(n+1),ch=new Int32Array(n+1);for(let i=0;i<n;i++){cq[i+1]=cq[i]+q[i];cn[i+1]=cn[i]+nt[i];ch[i+1]=ch[i]+h[i]}return{cq,cn,ch}};
    const B=dense(x.B),S=dense(x.S),hasBany=!!(x.B&&x.B.length);
    const OI=new Float64Array(n).fill(NaN);{let j=0,v=NaN;const O=x.O||[];for(let i=0;i<n;i++){const end=t0+(i+1)*H;while(j<O.length&&O[j][0]<=end){v=O[j][1];j++}OI[i]=v}}
    const Ft=F.map(r=>r[0]),Fc=[0];for(const r of F)Fc.push(Fc[Fc.length-1]+r[1]);
    const ub=t=>{let a=0,z=Ft.length;while(a<z){const m=(a+z)>>1;if(Ft[m]<=t)a=m+1;else z=m}return a};
    const fsum=(t1,t2)=>!Ft.length||t1<Ft[0]-9*H?NaN:Fc[ub(t2)]-Fc[ub(t1)];
    const f8at=t=>{const k=ub(t);if(k<2)return NaN;const iv=Ft[k-1]-Ft[k-2];return iv>0&&t-Ft[k-1]<=9*H?F[k-1][1]*(8*H/iv):NaN};
    const ctv=new Float64Array(n+1);for(let i=0;i<n;i++)ctv[i+1]=ctv[i]+tv[i];
    const vrA=new Float64Array(n).fill(NaN),r24A=new Float64Array(n).fill(NaN),pb=new Uint8Array(n),bpb=new Uint8Array(n);
    for(let i=192;i<n;i++){const v24=ctv[i+1]-ctv[i-23],vb=(ctv[i-23]-ctv[i-191])/7,r=cl[i]/cl[i-24]-1,vr=vb>0?v24/vb:NaN;r24A[i]=r;vrA[i]=vr;if(r>=.05&&vr>=5){pb[i]=1;if(r>=.2)bpb[i]=1}}
    const cpb=new Int32Array(n+1),cbp=new Int32Array(n+1);for(let i=0;i<n;i++){cpb[i+1]=cpb[i]+pb[i];cbp[i+1]=cbp[i]+bpb[i]}
    const clr=new Float64Array(n+1);for(let i=1;i<n;i++){const l=Math.log(cl[i]/cl[i-1]);clr[i+1]=clr[i]+l*l}
    const mx=(a,z)=>{let m=-Infinity;for(let i=Math.max(0,a);i<=z;i++)if(hi[i]>m)m=hi[i];return m},mn=(a,z)=>{let m=Infinity;for(let i=Math.max(0,a);i<=z;i++)if(lo[i]<m)m=lo[i];return m};
    const fl=(X,i,w,need)=>{const cnt=X.ch[i+1]-X.ch[i+1-w],q=X.cq[i+1]-X.cq[i+1-w];return cnt>=need&&q>0?(X.cn[i+1]-X.cn[i+1-w])/q:NaN};
    /* 거래 한 건: 봉 j에서 가격 e로 진입(d=1 롱, -1 숏). 손절 sl, 익절 tp(0이면 없음), hold시간 뒤 종가 청산. 같은 봉에서 손절·익절이 둘 다 닿으면 손절로 침.
       same=true면 봉 j 안에서 지정가로 체결된 것이라 같은 봉의 손절도 봄. gv는 비용 빼기 전 수익률, f는 보유 중 펀딩비 합(양수면 롱이 냄), b는 같은 기간 BTC 수익률 */
    const go=(j,e,d,sl,tp,hold,same)=>{if(j+hold>=n)return null;const st=e*(1-d*sl),tpx=tp?e*(1+d*tp):0,te=t0+(same?j:j+1)*H;
      const fin=(m,xx,why)=>({d,j,m,e,x:xx,gv:d*(xx/e-1),why,te,tx:t0+(m+1)*H,f:fsum(te,t0+(m+1)*H),b:bret(g0+j,g0+m)});
      if(same&&(d>0?lo[j]<=st:hi[j]>=st))return fin(j,st,1);
      for(let m=j+1;m<=j+hold;m++){if(d<0?hi[m]>=st:lo[m]<=st)return fin(m,d<0?Math.max(op[m],st):Math.min(op[m],st),1);
        if(tpx&&(d<0?lo[m]<=tpx:hi[m]>=tpx))return fin(m,d<0?Math.min(op[m],tpx):Math.max(op[m],tpx),2)}
      return fin(j+hold,cl[j+hold],3)};
    /* 격자: 진입 봉·가격을 진입 방식별로 한 번 구한 뒤 손절·익절·보유시간 조합을 모두 돌림 */
    const grid=i=>{const M=RS.TL.length,gv=new Float32Array(M).fill(NaN),ff=new Float32Array(M).fill(NaN),bb=new Float32Array(M).fill(NaN),eo=new Int16Array(M).fill(-1),why=new Uint8Array(M),EN={},fe={};
      EN.now=[i,cl[i],false];
      {let hm=hi[i],j10=-1,j5=-1;for(let m=i+1;m<=i+48&&m<n;m++){if(hi[m]>hm)hm=hi[m];if(j5<0&&cl[m]<=hm*.95)j5=m;if(cl[m]<=hm*.9){j10=m;break}}if(j10>0)EN.pk10=[j10,cl[j10],false];if(j5>0)EN.pk5=[j5,cl[j5],false]}
      if(i+24<n)EN.d24=[i+24,cl[i+24],false];
      {const L3=Math.min(lo[i],lo[i-1],lo[i-2]);for(let m=i+1;m<=i+24&&m<n;m++){if(lo[m]<L3){EN.lo3=[m,Math.min(op[m],L3),true];break}}}
      for(const [nm,fr] of [['dip10',.9],['dip5',.95]]){const Lm=cl[i]*fr;for(let m=i+1;m<=i+48&&m<n;m++){if(lo[m]<=Lm){EN[nm]=[m,Math.min(op[m],Lm),true];break}}}
      if(i+24<n&&cl[i+24]>=cl[i])EN.h24=[i+24,cl[i+24],false];
      {let hm=mx(i-23,i),lw=Infinity;for(let m=i+1;m<=i+72&&m<n;m++){if(m-i>=4&&lw<=hm*.95&&cl[m]>hm){EN.brk=[m,cl[m],false];break}if(lo[m]<lw)lw=lo[m];if(hi[m]>hm){hm=hi[m];lw=Infinity}}}
      for(let k=0;k<M;k++){const t=RS.TL[k],en=EN[t.en];if(!en)continue;const r=go(en[0],en[1],t.d,t.sl,t.tp,t.hold,en[2]);if(!r)continue;gv[k]=r.gv;ff[k]=r.f;bb[k]=r.b;eo[k]=en[0]-i;why[k]=r.why}
      for(const k in EN)fe[k]=f8at(t0+(EN[k][2]?EN[k][0]:EN[k][0]+1)*H);
      return{gv,f:ff,b:bb,eo,why,fe}};
    const mk=(i,noGrid)=>{const tb=t0+i*H,e={sym,ci,i,g:g0+i,t:tb+H,p:cl[i],r24:r24A[i],vr:vrA[i],v24:ctv[i+1]-ctv[i-23]};
      const has=B.ch[i+1]-B.ch[i-23]>=20,bqs=B.cq[i+1]-B.cq[i-23],fNet=B.cn[i+1]-B.cn[i-23],fcv=has&&bqs>0?fNet/bqs:null;
      const sHas=S.ch[i+1]-S.ch[i-23]>=20,sqs=S.cq[i+1]-S.cq[i-23],sNet=S.cn[i+1]-S.cn[i-23],scv=sHas&&sqs>0?sNet/sqs:null;
      const spotBuy=scv!=null&&scv>=.02&&sNet>Math.max(0,has?fNet:0);
      e.fcv=fcv;e.scv=scv;e.hasB=has;e.hasS=sHas;e.ld=spotBuy?'spot':fcv==null?'na':fcv>=.02?'fut':fcv<0?'futNeg':'mix';
      e.sfr=has&&sHas&&sqs>0?bqs/sqs:null;
      e.f24=fsum(e.t-24*H,e.t);e.f72=fsum(e.t-72*H,e.t);e.f8=f8at(e.t);
      e.oi24=isFinite(OI[i])&&isFinite(OI[i-24])&&OI[i-24]>0?OI[i]/OI[i-24]-1:null;
      e.brk30=i-744>=0?(cl[i]>=mx(i-744,i-24)?1:0):null;e.brk90=i-2184>=0?(cl[i]>=mx(i-2184,i-24)?1:0):null;
      e.dd90=cl[i]/mx(i-2160,i)-1;e.hist=i/24;
      e.r7=cl[i]/cl[i-168]-1;e.r30=i>=720?cl[i]/cl[i-720]-1:null;e.pre7=cl[i-24]/cl[i-168]-1;
      e.last3=cl[i]/cl[i-3]-1;e.wick=hi[i]>lo[i]?(hi[i]-cl[i])/(hi[i]-lo[i]):0;e.fromhi=cl[i]/mx(i-23,i)-1;
      e.tv30=(ctv[i-23]-ctv[Math.max(0,i-23-720)])/(Math.min(720,i-23)/24);
      e.rv30=i>=720?Math.sqrt((clr[i-23]-clr[Math.max(1,i-23-720)])/Math.min(720,i-24))*Math.sqrt(24):null;
      e.age=t0>RS.FROM+3*D?i/24:null;e.br=breg(e.g);e.b24=bret(e.g-24,e.g);
      const fw=h=>i+h<n?cl[i+h]/cl[i]-1:null,bw=h=>{const v=bret(e.g,e.g+h);return isFinite(v)?v:null};
      e.o24=fw(24);e.o72=fw(72);e.o168=fw(168);e.bo24=bw(24);e.bo72=bw(72);e.bo168=bw(168);
      if(i+72<n){e.mfe=mx(i+1,i+72)/cl[i]-1;e.mae=mn(i+1,i+72)/cl[i]-1}
      e.oh=[1,3,6,12].map(fw);e.boh=[1,3,6,12].map(bw);if(i+24<n){e.mfe24=mx(i+1,i+24)/cl[i]-1;e.mae24=mn(i+1,i+24)/cl[i]-1}
      if(!noGrid)e.G=grid(i);
      if(i+168<n){e.mfe7=mx(i+1,i+168)/cl[i]-1;e.mae7=mn(i+1,i+168)/cl[i]-1}
      e.fo72=fsum(e.t,e.t+72*H);
      const T={};e.T=T;
      T.S0=go(i,cl[i],-1,.15,0,72);T.S0w=go(i,cl[i],-1,.3,0,72);
      {let hm=hi[i],j=-1;for(let m=i+1;m<=i+48&&m<n;m++){if(hi[m]>hm)hm=hi[m];if(cl[m]<=hm*.9){j=m;break}}if(j>0){T.S10=go(j,cl[j],-1,.15,0,48);if(T.S10)T.S10.hm=hm}}
      T.L0=go(i,cl[i],1,.1,.2,72);T.L0n=go(i,cl[i],1,.1,0,72);
      {const Lm=cl[i]*.9;let j=-1;for(let m=i+1;m<=i+48&&m<n;m++){if(lo[m]<=Lm){j=m;break}}if(j>0)T.LD=go(j,Math.min(op[j],Lm),1,.1,.2,72,true)}
      if(i+24<n&&cl[i+24]>=cl[i]){T.LH=go(i+24,cl[i+24],1,.1,.2,48);T.LHn=go(i+24,cl[i+24],1,.1,0,72)}
      {let hm=mx(i-23,i),lw=Infinity,j=-1;for(let m=i+1;m<=i+72&&m<n;m++){if(m-i>=4&&lw<=hm*.95&&cl[m]>hm){j=m;break}if(lo[m]<lw)lw=lo[m];if(hi[m]>hm){hm=hi[m];lw=Infinity}}if(j>0)T.LB=go(j,cl[j],1,.1,.2,48)}
      return e};
    /* 급등 사건(실전 목록과 같은 기준): 24시간 +5%↑ + 거래량 평소 5배↑가 처음 함께 선 봉, 같은 코인은 72시간에 한 번 */
    const evT=[];let lastE=-1e18;
    for(let i=192;i<n;i++){if(!pb[i])continue;const tb=t0+i*H;if(tb-lastE<72*H)continue;lastE=tb;const e=mk(i);e.np30=evT.filter(k=>k>=i-720).length;e.dsp=evT.length?(i-evT[evT.length-1])/24:null;evT.push(i);EV.push(e)}
    /* 연구 화면과 같은 기준(검산용): 거래량 5배만으로 72시간에 한 번 고른 뒤 그 봉이 +5%↑인 것 */
    {let lastS=-1e18;for(let i=192;i<n;i++){const tb=t0+i*H;if(tb<RS.FROMS||!(vrA[i]>=5))continue;if(tb-lastS<72*H)continue;lastS=tb;if(r24A[i]>=.05)EVS.push(mk(i,true))}}
    /* 큰 급등: 24시간 +20%↑ + 거래량 5배↑가 처음 선 봉, 72시간에 한 번 */
    {let last2=-1e18;for(let i=192;i<n;i++){if(!bpb[i])continue;const tb=t0+i*H;if(tb-last2<72*H)continue;last2=tb;EV20.push(mk(i))}}
    /* 날마다 00:00(UTC) 종가 기준 한 줄: 그때까지의 특징과 그 뒤 결과 */
    const c=P.c;let ep=0;
    for(let i=744;i<n;i++){if(((t0+(i+1)*H)%D)!==0)continue;if(P.n>=P.cap)break;const r=P.n++,t=t0+(i+1)*H,p=cl[i];
      while(ep<evT.length&&evT[ep]<=i)ep++;
      c.coin[r]=ci;c.g[r]=g0+i;c.day[r]=Math.round(t/D);c.hasB[r]=hasBany?1:0;
      c.r1[r]=p/cl[i-24]-1;c.r3[r]=p/cl[i-72]-1;c.r7[r]=p/cl[i-168]-1;c.r30[r]=p/cl[i-720]-1;
      c.vr[r]=vrA[i];c.tv1[r]=ctv[i+1]-ctv[i-23];c.tv30[r]=(ctv[i+1]-ctv[i+1-720])/30;
      const h7=mx(i-167,i),l7=mn(i-167,i),h30=mx(i-719,i),l30=mn(i-719,i),h2=mx(i-47,i),l2=mn(i-47,i);
      c.comp[r]=h30>l30?(h7-l7)/(h30-l30):NaN;c.pos48[r]=h2>l2?(p-l2)/(h2-l2):NaN;
      const rv7=Math.sqrt((clr[i+1]-clr[i+1-168])/168),rv30=Math.sqrt((clr[i+1]-clr[i+1-720])/720);c.rvr[r]=rv30>0?rv7/rv30:NaN;c.rv30[r]=rv30*Math.sqrt(24);
      c.pos30[r]=h30>l30?(p-l30)/(h30-l30):NaN;c.dd90[r]=p/mx(i-2159,i)-1;
      if(isFinite(OI[i])){if(isFinite(OI[i-168])&&OI[i-168]>0)c.oi7[r]=OI[i]/OI[i-168]-1;if(isFinite(OI[i-24])&&OI[i-24]>0)c.oi1[r]=OI[i]/OI[i-24]-1}
      c.scv7[r]=fl(S,i,168,120);c.fcv7[r]=fl(B,i,168,120);c.scv1[r]=fl(S,i,24,20);c.fcv1[r]=fl(B,i,24,20);c.fcv4[r]=fl(B,i,4,3);
      c.f8[r]=f8at(t);c.f24[r]=fsum(t-24*H,t);c.f72[r]=fsum(t-72*H,t);c.f7d[r]=fsum(t-168*H,t);
      {let k=0;for(let q=ep-1;q>=0&&evT[q]>=i-720;q--)k++;c.np30[r]=k;c.dsp[r]=ep>0?(i-evT[ep-1])/24:NaN}
      c.inPump[r]=cpb[i+1]-cpb[i-71]>0?1:0;c.age[r]=t0>RS.FROM+3*D?i/24:NaN;c.breg[r]=breg(g0+i);
      if(i+24<n){c.f1[r]=cl[i+24]/p-1;c.b1[r]=bret(g0+i,g0+i+24);c.fd1[r]=fsum(t,t+24*H);c.pm1[r]=cpb[i+25]-cpb[i+1]>0?1:0}
      if(i+72<n){c.f3[r]=cl[i+72]/p-1;c.b3[r]=bret(g0+i,g0+i+72);c.fd3[r]=fsum(t,t+72*H);c.pm3[r]=cpb[i+73]-cpb[i+1]>0?1:0}
      if(i+168<n){c.f7[r]=cl[i+168]/p-1;c.b7[r]=bret(g0+i,g0+i+168);c.fd7[r]=fsum(t,t+168*H);c.mfe7[r]=mx(i+1,i+168)/p-1;c.mae7[r]=mn(i+1,i+168)/p-1;
        c.pm7[r]=cpb[i+169]-cpb[i+1]>0?1:0;c.bp7[r]=cbp[i+169]-cbp[i+1]>0?1:0;
        const L=go(i,p,1,.1,.25,168);if(L){c.L1[r]=L.gv;c.L1b[r]=L.b;c.L1f[r]=L.f;c.L1w[r]=L.why}
        /* 급등 신호가 뜨면 그 봉 종가에 팔기(PX), 같은 것에 손절 −10%(PS). 급등이 없으면 7일 뒤 종가 */
        {let j=-1;if(c.pm7[r]===1){for(let m=i+1;m<=i+168;m++)if(pb[m]){j=m;break}}const xm=j>0?j:i+168;c.PX[r]=cl[xm]/p-1;c.PXf[r]=fsum(t,t0+(xm+1)*H);c.PXb[r]=bret(g0+i,g0+xm);c.PXh[r]=xm-i;
          let sm=-1,sx=0;const st=p*.9;for(let m=i+1;m<=xm;m++){if(lo[m]<=st){sm=m;sx=Math.min(op[m],st);break}}
          if(sm>0){c.PS[r]=sx/p-1;c.PSf[r]=fsum(t,t0+(sm+1)*H);c.PSb[r]=bret(g0+i,g0+sm);c.PSw[r]=1}else{c.PS[r]=c.PX[r];c.PSf[r]=c.PXf[r];c.PSb[r]=c.PXb[r];c.PSw[r]=j>0?2:3}}}
    }
  }
};
/* ---- 집계 도구 ---- */
const mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:NaN;
const med=a=>{if(!a.length)return NaN;const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
const tstat=a=>{if(a.length<3)return NaN;const m=mean(a),sd=Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(a.length-1));return sd>0?m/(sd/Math.sqrt(a.length)):NaN};
const r2=v=>Math.round(v*1e4)/100,r1=v=>Math.round(v*100)/100;
RS.mean=mean;RS.med=med;RS.tstat=tstat;
RS._bd=()=>{if(!RS.byDay){const c=RS.P.c,m=new Map();for(let r=0;r<RS.P.n;r++){const d=c.day[r];let a=m.get(d);if(!a)m.set(d,a=[]);a.push(r)}RS.byDay=[...m.entries()].sort((a,b)=>a[0]-b[0])}};
/* 겹치는 기간 보정: h일 간격으로 띄운 표본의 t값을 시작일 h가지로 구해 그 중앙값 */
const pht=(S,h)=>{if(!S.length)return NaN;const d0=S[0].d,ts=[];for(let p=0;p<h;p++){const t=tstat(S.filter(x=>(x.d-d0)%h===p).map(x=>x.v));if(isFinite(t))ts.push(t)}return ts.length?med(ts):NaN};
const ser=(S,h)=>{const sd=RS.SPLIT/D,A=S.filter(x=>x.d<sd),B=S.filter(x=>x.d>=sd);return{m:r2(mean(S.map(x=>x.v))),t:r1(pht(S,h)),a:r2(mean(A.map(x=>x.v))),ta:r1(pht(A,h)),b:r2(mean(B.map(x=>x.v))),tb:r1(pht(B,h))}};
/* 날마다 특징 f로 줄 세워 q등분하고 등분별 결과 y의 평균을 날짜 평균. top=맨 위 등분−전체, bot=맨 아래−전체, sp=위−아래 */
RS.xs=function(f,y,o={}){const c=RS.P.c,h=o.h||7,q=o.q||5,filt=o.filt||null,ysub=o.ysub||null;RS._bd();const days=[];
  for(const [d,rows] of RS.byDay){const L=[];for(const r of rows){const fv=typeof f==='function'?f(c,r):c[f][r];let yv=typeof y==='function'?y(c,r):c[y][r];if(ysub)yv-=c[ysub][r];if(!isFinite(fv)||!isFinite(yv))continue;if(filt&&!filt(c,r))continue;L.push([fv,yv])}
    if(L.length<(o.minN||40))continue;L.sort((a,b)=>a[0]-b[0]);const bm=new Array(q).fill(0),bn=new Array(q).fill(0);let all=0;
    L.forEach((v,k)=>{const b=Math.min(q-1,Math.floor(k*q/L.length));bm[b]+=v[1];bn[b]++;all+=v[1]});
    days.push({d,n:L.length,m:bm.map((s,k)=>s/bn[k]),all:all/L.length,c1:L[Math.floor(L.length/q)][0],c2:L[Math.floor(L.length*(q-1)/q)][0]})}
  if(days.length<10)return{days:days.length};
  return{days:days.length,nAvg:Math.round(mean(days.map(x=>x.n))),cut:[med(days.map(x=>x.c1)),med(days.map(x=>x.c2))].map(v=>Math.round(v*1e4)/1e4),
    q:[...Array(q)].map((_,k)=>r2(mean(days.map(x=>x.m[k])))),all:r2(mean(days.map(x=>x.all))),
    sp:ser(days.map(x=>({d:x.d,v:x.m[q-1]-x.m[0]})),h),top:ser(days.map(x=>({d:x.d,v:x.m[q-1]-x.all})),h),bot:ser(days.map(x=>({d:x.d,v:x.m[0]-x.all})),h)}};
RS.xf=(name,r)=>r.q?`${name} | q[${r.q.join(' ')}] all ${r.all} | sp ${r.sp.m} t${r.sp.t} (A ${r.sp.a} t${r.sp.ta} / B ${r.sp.b} t${r.sp.tb}) | top ${r.top.m} t${r.top.t} (A ${r.top.a}/B ${r.top.b}) | bot ${r.bot.m} t${r.bot.t} (A ${r.bot.a}/B ${r.bot.b}) | cut ${r.cut.join('~')} n${r.nAvg} d${r.days}`:`${name} | days ${r.days}`;
/* 날마다 key로 묶어 묶음 평균−그날 전체 평균 */
RS.grp=function(key,y,o={}){const c=RS.P.c,h=o.h||7,ysub=o.ysub,filt=o.filt;RS._bd();const days=[];
  for(const [d,rows] of RS.byDay){const G=new Map();let all=0,na=0;
    for(const r of rows){let yv=typeof y==='function'?y(c,r):c[y][r];if(ysub)yv-=c[ysub][r];if(!isFinite(yv))continue;if(filt&&!filt(c,r))continue;const k=key(c,r);if(k==null)continue;all+=yv;na++;let g=G.get(k);if(!g)G.set(k,g=[0,0]);g[0]+=yv;g[1]++}
    if(na<(o.minN||40))continue;days.push({d,all:all/na,na,G})}
  const keys=[...new Set(days.flatMap(x=>[...x.G.keys()]))].sort();
  return keys.map(k=>{const S=days.filter(x=>x.G.has(k)&&x.G.get(k)[1]>=(o.minG||1)).map(x=>{const g=x.G.get(k);return{d:x.d,v:g[0]/g[1]-x.all,raw:g[0]/g[1],n:g[1]}});const s=ser(S,h);
    return `${k}: days ${S.length} n/day ${r1(mean(S.map(x=>x.n)))} tot ${S.reduce((a,x)=>a+x.n,0)} | raw ${r2(mean(S.map(x=>x.raw)))} | ex ${s.m} t${s.t} (A ${s.a} t${s.ta} / B ${s.b} t${s.tb})`}).join('\n')+`\nall: ${r2(mean(days.map(x=>x.all)))} days ${days.length}`};
/* 사건 목록 L에 거래 틀 k를 붙인 성적. o: cost(왕복 비용), slip(손절 때 추가 미끄러짐), fund(펀딩비 반영), hedge(BTC 반대 포지션으로 시장 움직임 제거) */
RS.vals=function(L,k,o={}){const cost=o.cost??.0015,slip=o.slip??0,X=[];
  for(const e of L){const t=e.T[k];if(!t)continue;let v=t.gv-cost-(t.why===1?slip:0);if(o.fund){if(!isFinite(t.f))continue;v-=t.d*t.f}if(o.hedge){if(!isFinite(t.b))continue;v-=t.d*t.b}X.push({v,t:t.te,why:t.why,e})}return X};
RS.st=function(X,sig){if(!X.length)return{n:0};const V=X.map(x=>x.v),w=V.filter(v=>v>0),sw=w.reduce((s,v)=>s+v,0),sl=-V.filter(v=>v<=0).reduce((s,v)=>s+v,0);
  const cl=(per,fn)=>{const m=new Map();for(const x of X){const k=fn(x.t);(m.get(k)||m.set(k,[]).get(k)).push(x.v)}return[...m.values()].map(mean)};
  const dm=cl(0,t=>Math.floor(t/D)),wm=cl(0,t=>Math.floor(t/(7*D))),mm=cl(0,t=>new Date(t).toISOString().slice(0,7)),A=X.filter(x=>x.t<RS.SPLIT).map(x=>x.v),B=X.filter(x=>x.t>=RS.SPLIT).map(x=>x.v);
  return{n:X.length,sig,win:Math.round(w.length/V.length*100),avg:r2(mean(V)),med:r2(med(V)),pf:sl>0?r1(sw/sl):null,stop:Math.round(X.filter(x=>x.why===1).length/X.length*100),worst:r2(Math.min(...V)),best:r2(Math.max(...V)),
    tDay:r1(tstat(dm)),tWk:r1(tstat(wm)),mo:mm.filter(v=>v>0).length+'/'+mm.length,A:A.length?r2(mean(A)):null,nA:A.length,tA:r1(tstat(A)),B:B.length?r2(mean(B)):null,nB:B.length,tB:r1(tstat(B))}};
RS.tr=(L,k,o)=>RS.st(RS.vals(L,k,o),L.length);
RS.fmt=s=>s.n?`n${s.n}/${s.sig} 승${s.win}% 평균${s.avg} 중앙${s.med} PF${s.pf} 손절${s.stop}% 최악${s.worst} 최고${s.best} t일${s.tDay} t주${s.tWk} 달${s.mo} | 앞${s.A}(${s.nA},t${s.tA}) 뒤${s.B}(${s.nB},t${s.tB})`:'n0';
RS.T=(L,k,o)=>RS.fmt(RS.tr(L,k,o));
/* 특징별 3등분(경계는 앞 기간에서 정함) 성적: 앞/뒤 기간 따로 */
RS.cut3=(L,fn)=>{const v=L.filter(e=>e.t<RS.SPLIT).map(fn).filter(x=>x!=null&&isFinite(x)).sort((a,b)=>a-b);return v.length<30?null:[v[Math.floor(v.length/3)],v[Math.floor(v.length*2/3)]]};
RS.scr=function(L,feats,k,o={}){const out=[];for(const [nm,fn] of feats){const cu=o.cuts&&o.cuts[nm]||RS.cut3(L,fn);if(!cu){out.push(nm+': 표본 부족');continue}
    const G=[[],[],[]];for(const e of L){const v=fn(e);if(v==null||!isFinite(v))continue;G[v<cu[0]?0:v<cu[1]?1:2].push(e)}
    const S=G.map(g=>RS.tr(g,k,o));const f=s=>s.n?`${s.avg}(${s.n},승${s.win})`:'-',fa=s=>s.n?`${s.A}(${s.nA})`:'-',fb=s=>s.n?`${s.B}(${s.nB})`:'-';
    out.push(`${nm} [${cu.map(v=>Math.round(v*1e4)/1e4).join(', ')}] 전체 ${S.map(f).join(' | ')} || 앞 ${S.map(fa).join(' | ')} || 뒤 ${S.map(fb).join(' | ')}`)}
  return out.join('\n')};
/* 격자 거래 틀 id의 거래별 값과 성적 */
RS.gvals=function(L,id,o={}){const k=RS.TI[id];if(k==null)throw new Error('no template '+id);const d=RS.TL[k].d,cost=o.cost??.0015,X=[];
  for(const e of L){const G=e.G;if(!G)continue;const g=G.gv[k];if(!isFinite(g))continue;let v=g-cost;if(o.fund){const f=G.f[k];if(!isFinite(f))continue;v-=d*f}if(o.hedge){const b=G.b[k];if(!isFinite(b))continue;v-=d*b}
    if(o.slip&&G.why[k]===1)v-=o.slip;if(o.femin!=null){const fe=G.fe[RS.TL[k].en];if(!(fe>=o.femin))continue}X.push({v,t:e.t+G.eo[k]*H,why:G.why[k],e})}return X};
RS.gst=(L,id,o)=>RS.st(RS.gvals(L,id,o),L.length);
/* 앞 기간(A)에서 틀마다 성적을 내고 같은 틀의 뒤 기간(B) 성적을 나란히 */
RS.scan=function(L,dir,o={}){const A=L.filter(e=>e.t<RS.SPLIT),B=L.filter(e=>e.t>=RS.SPLIT),R=[];
  for(const t of RS.TL){if(t.d!==dir)continue;if(o.only&&!o.only(t))continue;const a=RS.st(RS.gvals(A,t.id,o),A.length);if(!a.n||a.n<(o.minA||80))continue;R.push({id:t.id,a,b:RS.st(RS.gvals(B,t.id,o),B.length)})}return R};
RS._h=[RS.gvals,RS.gst,RS.scan,RS.build,RS.xs,RS.xf,RS.grp,RS.vals,RS.st,RS.tr,RS.fmt,RS.T,RS.cut3,RS.scr,RS._bd,mean,med,tstat,r2,r1,pht,ser];RS.ok=3;
})();

/* ===== 덧붙임 (2026-12-07): 날마다 목록(미리 담기) 시험과, 연구 화면 표에 실은 숫자를 뽑는 함수 =====
   RS.build()가 끝난 뒤 RS.prep()을 한 번 부르고, RS.tables()가 study.html의 2026-12-07 표에 들어간 값을 돌려준다. */
(function(){
const RS=window.RS,H=3600e3,D=24*H,mean=RS.mean,med=RS.med,tstat=RS.tstat,r2=v=>Math.round(v*1e4)/100,r1=v=>Math.round(v*100)/100;
/* 겹치는 기간 보정 t값 (본문 pht와 같음) */
const pht=(S,h)=>{if(!S.length)return NaN;const d0=S[0].d,ts=[];for(let q=0;q<h;q++){const t=tstat(S.filter(x=>(x.d-d0)%h===q).map(x=>x.v));if(isFinite(t))ts.push(t)}return ts.length?med(ts):NaN};
/* 날마다 순위 열. q_*: 그날 5등분(0=가장 낮음), sz3: 30일 평균 거래대금 3등분(0=작음), tvrk: 24시간 거래대금 순위(1=가장 큼) */
RS.prep=function(){const P=RS.P,c=P.c;RS._bd();
  const rank=(k,q,nm)=>{const a=new Float32Array(P.cap).fill(NaN);for(const [d,rows] of RS.byDay){const L=rows.filter(r=>isFinite(c[k][r])).sort((x,y)=>c[k][x]-c[k][y]);L.forEach((r,i)=>{a[r]=Math.min(q-1,Math.floor(i*q/L.length))})}c[nm]=a};
  for(const k of ['r1','vr','dd90','scv7','comp','rv30','r30'])rank(k,5,'q_'+k);rank('tv30',3,'sz3');
  const t=new Float32Array(P.cap).fill(NaN);for(const [d,rows] of RS.byDay)[...rows].sort((x,y)=>c.tv1[y]-c.tv1[x]).forEach((r,i)=>{t[r]=i+1});c.tvrk=t};
/* 목록 조건. true면 그날 목록에 넣음. null은 자료가 없어 판단 못 함 */
const np=(c,r)=>c.inPump[r]===0,f7=(c,r)=>c.f7d[r]*100;
RS.PPL=[
 ['전체(기준)',(c,r)=>true],
 ['급등 중 아닌 전체',(c,r)=>np(c,r)],
 ['PP1 펀딩 0.25~0.6%/7일 + 급등 중 아님',(c,r)=>np(c,r)&&f7(c,r)>=.25&&f7(c,r)<.6],
 ['PP1b 펀딩 0.25%↑/7일 + 급등 중 아님',(c,r)=>np(c,r)&&f7(c,r)>=.25],
 ['PP2 PP1 + 작거나 중간 크기',(c,r)=>np(c,r)&&f7(c,r)>=.25&&f7(c,r)<.6&&c.sz3[r]<=1],
 ['PP3 선물CVD 24h·4h 플러스 + 48h 범위 위쪽 60% + 급등 중 아님',(c,r)=>np(c,r)&&c.fcv1[r]>0&&c.fcv4[r]>0&&c.pos48[r]>.4],
 ['PP4 어제 상승 상위 20% + 급등 중 아님',(c,r)=>np(c,r)&&c.q_r1[r]===4],
 ['PP5 사이트 조건(펀딩 음수·CVD 플러스·범위 아래) 2개 이상',(c,r)=>{if(!isFinite(c.f8[r])||!isFinite(c.fcv1[r])||!isFinite(c.fcv4[r])||!isFinite(c.pos48[r]))return null;return((c.f8[r]<0)+(c.fcv1[r]>0&&c.fcv4[r]>0)+(c.pos48[r]<=.4))>=2}],
 ['PP6 90일 고점 대비 가장 많이 빠진 20% + 작은 크기 + 급등 중 아님',(c,r)=>np(c,r)&&c.q_dd90[r]===0&&c.sz3[r]===0],
 ['PP7 거래량 2~5배 + 가격 ±3% 안',(c,r)=>c.vr[r]>=2&&c.vr[r]<5&&Math.abs(c.r1[r])<=.03],
 ['PP8 현물 CVD 7일 상위 20% + 7일 가격 ±5% 안',(c,r)=>c.q_scv7[r]===4&&Math.abs(c.r7[r])<=.05],
 ['PP9 미결제약정 7일 +20%↑ + 7일 가격 ±5% 안 (최근 160일)',(c,r)=>isFinite(c.oi7[r])?(c.oi7[r]>=.2&&Math.abs(c.r7[r])<=.05):null],
 ['PP10 변동폭 압축 하위 20% (7일 범위/30일 범위)',(c,r)=>np(c,r)&&c.q_comp[r]===0],
 ['PP11 조건1: 가격 ±3% + 미결제약정 24h +8%↑ (최근 160일)',(c,r)=>isFinite(c.oi1[r])?(Math.abs(c.r1[r])<=.03&&c.oi1[r]>=.08):null],
 ['PP12 30일 수익률 상위 20% + 급등 중 아님',(c,r)=>np(c,r)&&c.q_r30[r]===4]];
/* 목록 하나의 성적: 날마다 목록 평균을 낸 뒤 날짜 평균. 비용 0.15%와 보유 중 펀딩비를 뺌.
   hold=7일 그냥 보유, PX=급등 신호가 뜨면 그 봉 종가에 팔기(없으면 7일 뒤), PS=PX에 손절 −10%, '전체대비'=같은 날 모든 코인 평균과의 차이 */
RS.pp2=function(name,cond){const c=RS.P.c,h=7,C=.0015,sd=RS.SPLIT/D;const Y={
  pm7:r=>c.pm7[r],hold:r=>c.f7[r]-c.fd7[r]-C,L1:r=>c.L1[r]-c.L1f[r]-C,
  PX:r=>c.PX[r]-c.PXf[r]-C,PXH:r=>c.PX[r]-c.PXf[r]-C-c.PXb[r],PS:r=>c.PS[r]-c.PSf[r]-C,PSH:r=>c.PS[r]-c.PSf[r]-C-c.PSb[r],
  win:r=>isFinite(c.PS[r])?(c.PS[r]-c.PSf[r]-C>0?1:0):NaN,stp:r=>isFinite(c.PSw[r])?(c.PSw[r]===1?1:0):NaN,sold:r=>isFinite(c.PSw[r])?(c.PSw[r]===2?1:0):NaN,
  pxg:r=>c.PSw[r]===2?c.PS[r]:NaN,hrs:r=>c.PXh[r]/24};
  const S={},U={};for(const k in Y){S[k]=[];U[k]=[]}let tot=0,nd=0;
  for(const [d,rows] of RS.byDay){const G=rows.filter(r=>cond(c,r)===true);if(!G.length)continue;let any=false;
    for(const k in Y){let a=0,n=0,ua=0,un=0;for(const r of rows){const v=Y[k](r);if(isFinite(v)){ua+=v;un++}}for(const r of G){const v=Y[k](r);if(isFinite(v)){a+=v;n++}}
      if(n&&un){S[k].push({d,v:a/n});U[k].push({d,v:a/n-ua/un});any=true}}
    if(any){tot+=G.length;nd++}}
  const f=(k,ex,pc=1)=>{const A=(ex?U:S)[k];if(!A.length)return '-';const a=A.filter(x=>x.d<sd),b=A.filter(x=>x.d>=sd),g=v=>pc?r2(v):r1(v);return `${g(mean(A.map(x=>x.v)))}(t${r1(pht(A,h))}; 앞${g(mean(a.map(x=>x.v)))} 뒤${g(mean(b.map(x=>x.v)))})`};
  return `# ${name}: ${nd}일, 하루 ${r1(tot/Math.max(1,nd))}개 | 7일 안 급등 ${f('pm7')}\n 7일 그냥 보유 ${f('hold')} 전체대비 ${f('hold',1)} | 손절10·익절25 ${f('L1')}\n 급등 뜨면 팔기(손절 없음) ${f('PX')} 전체대비 ${f('PX',1)} BTC헤지 ${f('PXH')}\n 급등 뜨면 팔기+손절10 ${f('PS')} 전체대비 ${f('PS',1)} BTC헤지 ${f('PSH')} | 이익 비율 ${f('win')} 손절 ${f('stp')} 급등에 판 비율 ${f('sold')} 그때 수익 ${f('pxg')} 평균 보유일 ${f('hrs',0,0)}`};

/* ---- 표 숫자 ---- */
/* 격자 거래 틀 한 줄: 펀딩비 전(pre)·펀딩비(fnd)·최종(avg) 등. o는 RS.gvals 옵션 */
const row=(L,id,o={})=>{const p=r2,k=RS.TI[id],d=RS.TL[k].d,cost=o.cost??.0015;let n=0,sp=0,sf=0;
 for(const e of L){const G=e.G;if(!G)continue;const g=G.gv[k],f=G.f[k];if(!isFinite(g)||!isFinite(f))continue;n++;sp+=g-cost;sf+=-d*f}
 const s=RS.gst(L,id,{fund:1,...o});return{sig:L.length,n:s.n,nf:n,win:s.win,pre:p(sp/n),fnd:p(sf/n),avg:s.avg,med:s.med,pf:s.pf,stop:s.stop,worst:s.worst,tWk:s.tWk,mo:s.mo,A:s.A,nA:s.nA,B:s.B,nB:s.nB}};
/* 급등 신호 뒤 가격 길 (BTC 대비 평균, %) */
RS.rEv=function(){const m=RS.mean,md=RS.med,A=e=>e.t<RS.SPLIT,B=e=>e.t>=RS.SPLIT,p=v=>Math.round(v*1e4)/100;
const E=RS.EV,sub={all:E,spot:E.filter(e=>e.ld==='spot'),fut:E.filter(e=>e.ld==='fut'),sm:E.filter(e=>e.r24<.1),r20:E.filter(e=>e.r24>=.2),r40:E.filter(e=>e.r24>=.4),brk:E.filter(e=>e.brk30===1),big:RS.EV20,bigspot:RS.EV20.filter(e=>e.ld==='spot'),nob:E.filter(e=>!e.hasB)};
const o={};
for(const k in sub){const L=sub[k],W=L.filter(e=>e.o72!=null),rel=(a,b,f)=>p(m(L.filter(e=>e[a]!=null&&e[b]!=null&&(!f||f(e))).map(e=>e[a]-e[b])));
 const h12=p(m(L.filter(e=>e.oh[3]!=null&&e.boh[3]!=null).map(e=>e.oh[3]-e.boh[3])));
 o[k]={n:L.length,nA:L.filter(A).length,nB:L.filter(B).length,n72:W.length,dn:Math.round(W.filter(e=>e.o72<0).length/W.length*100),med72:p(md(W.map(e=>e.o72))),avg72:p(m(W.map(e=>e.o72))),
  h12,d1:rel('o24','bo24'),d3:rel('o72','bo72'),d3A:rel('o72','bo72',A),d3B:rel('o72','bo72',B),d7:rel('o168','bo168'),d7A:rel('o168','bo168',A),d7B:rel('o168','bo168',B),med7:p(md(L.filter(e=>e.o168!=null).map(e=>e.o168))),
  up20:Math.round(W.filter(e=>e.mfe>=.2).length/W.length*100),up10:Math.round(W.filter(e=>e.mfe>=.1).length/W.length*100),dn10:Math.round(W.filter(e=>e.mae<=-.1).length/W.length*100),dn20:Math.round(W.filter(e=>e.mae<=-.2).length/W.length*100)}}
const c=RS.P.c,N=RS.P.n,sd=Math.round(RS.SPLIT/864e5);
const bl=(fk,bk)=>{let s=0,n=0,sa=0,na=0,sb=0,nb=0;for(let r=0;r<N;r++){const v=c[fk][r]-c[bk][r];if(isFinite(v)){s+=v;n++;if(c.day[r]<sd){sa+=v;na++}else{sb+=v;nb++}}}return[p(s/n),p(sa/na),p(sb/nb),n]};
const f3=[];let dn=0;for(let r=0;r<N;r++){const v=c.f3[r];if(isFinite(v)){f3.push(v);if(v<0)dn++}}
let u10=0,d10=0,n7=0;for(let r=0;r<N;r++){if(isFinite(c.mfe7[r])){n7++;if(c.mfe7[r]>=.25)u10++;if(c.mae7[r]<=-.1)d10++}}
o.base={n:N,n3:f3.length,dn:Math.round(dn/f3.length*100),med72:p(md(f3)),avg72:p(m(f3)),d1:bl('f1','b1'),d3:bl('f3','b3'),d7:bl('f7','b7'),up25_7:p(u10/n7),dn10_7:p(d10/n7)};
return o};
/* 급등 뒤 숏 */
RS.rShort=function(){const p=v=>Math.round(v*1e4)/100,E=RS.EV,E2=RS.EV20;
const S10='S|pk10|0.15|0|48',S0='S|now|0.15|0|72',sp=E.filter(e=>e.ld==='spot'),bs=E2.filter(e=>e.ld==='spot'),o={};
o.all_now=row(E,S0);o.all_pk=row(E,S10);o.spot_now=row(sp,S0);o.spot_pk=row(sp,S10);o.fut_pk=row(E.filter(e=>e.ld==='fut'),S10);o.futneg_pk=row(E.filter(e=>e.ld==='futNeg'),S10);
o.big_pk=row(E2,S10);o.bs_pk=row(bs,S10);o.bs_now=row(bs,S0);o.bs_wide=row(bs,'S|pk10|0.3|0|72');o.bs_hedge=row(bs,S10,{hedge:1});o.bs_stress=row(bs,S10,{cost:.003,slip:.01});
o.bns_pk=row(E2.filter(e=>e.ld!=='spot'),S10);o.spot_u20=row(sp.filter(e=>e.r24<.2),S10);
const cu=RS.cut3(bs,e=>e.tv30);o.bs_cut=cu.map(v=>Math.round(v));o.bs_sz=[bs.filter(e=>e.tv30<cu[0]),bs.filter(e=>e.tv30>=cu[0]&&e.tv30<cu[1]),bs.filter(e=>e.tv30>=cu[1])].map(L=>{const r=row(L,S10);return[r.n,r.win,r.avg,r.A,r.B]});
o.spot_bins=[[.05,.1],[.1,.15],[.15,.2],[.2,.3],[.3,99]].map(b=>{const r=row(sp.filter(e=>e.r24>=b[0]&&e.r24<b[1]),S10);return[r.n,r.win,r.avg,r.A,r.B]});
const fam=(L,dir,en)=>{const R=RS.scan(L,dir,{fund:1,minA:1,only:t=>t.en===en});return[R.length,R.filter(x=>x.a.avg>0&&x.b.n&&x.b.avg>0).length]};
o.fam_bs_pk=fam(bs,-1,'pk10');o.fam_bs_now=fam(bs,-1,'now');
const R=RS.scan(E,-1,{fund:1});const byT=[...R].sort((a,b)=>b.a.tWk-a.a.tWk).slice(0,20),byA=[...R].sort((a,b)=>b.a.avg-a.a.avg).slice(0,20);
o.scanS={n:R.length,posA:R.filter(x=>x.a.avg>0).length,posB:R.filter(x=>x.b.avg>0).length,both:R.filter(x=>x.a.avg>0&&x.b.avg>0).length,top20t:byT.filter(x=>x.b.avg>0).length,top20a:byA.filter(x=>x.b.avg>0).length,mA:RS.mean(R.map(x=>x.a.avg)),mB:RS.mean(R.map(x=>x.b.avg))};
const k=RS.TI[S10],F=[];for(const e of E){const G=e.G;if(G&&isFinite(G.gv[k])&&isFinite(G.f[k]))F.push({f:G.f[k],e})}F.sort((a,b)=>a.f-b.f);const q=x=>p(F[Math.floor(F.length*x)].f);
o.fundS={n:F.length,mean:p(RS.mean(F.map(x=>x.f))),med:q(.5),p5:q(.05),p1:q(.01),min:p(F[0].f),minSym:F[0].e.sym,minT:new Date(F[0].e.t).toISOString().slice(0,13),lt1:Math.round(F.filter(x=>x.f<-.01).length/F.length*1000)/10};
return o};
/* 추격 롱 */
RS.rLong=function(){const p=v=>Math.round(v*1e4)/100,E=RS.EV;
const L0='L|now|0.1|0.2|72',LD='L|dip10|0.1|0.2|72',LB='L|brk|0.1|0.2|48',LH='L|h24|0.1|0.2|48',sp=E.filter(e=>e.ld==='spot'),fu=E.filter(e=>e.ld==='fut'),sm=E.filter(e=>e.r24<.1),bk=E.filter(e=>e.brk30===1),o={};
o.all_now=row(E,L0);o.all_h24=row(E,LH);o.all_brk=row(E,LB);o.all_dip=row(E,LD);o.spot_now=row(sp,L0);o.spot_dip=row(sp,LD);o.spot_brk=row(sp,LB);o.brk30_now=row(bk,L0);o.brk30_brk=row(bk,LB);
o.sm_dip=row(sm,LD);o.sm_hedge=row(sm,LD,{hedge:1});o.sm_stress=row(sm,LD,{cost:.003,slip:.01});o.sm_now=row(sm,L0);
o.fut_now=row(fu,L0);o.fut_brk=row(fu,LB);o.fut_brk50=row(fu,'L|brk|0.1|0.5|72');o.fut_h24=row(fu,LH);o.fut_brk_hedge=row(fu,LB,{hedge:1});o.fut_brk_stress=row(fu,LB,{cost:.003,slip:.01});
o.big_now=row(RS.EV20,L0);
o.dip_bins=[[.05,.075],[.075,.1],[.1,.125],[.125,.15],[.15,.2],[.2,99]].map(b=>{const r=row(E.filter(e=>e.r24>=b[0]&&e.r24<b[1]),LD);return[r.n,r.win,r.avg,r.A,r.B]});
o.sm_breg=[sm.filter(e=>e.br<=-.1),sm.filter(e=>e.br>-.1&&e.br<.1),sm.filter(e=>e.br>=.1)].map(L=>{const r=row(L,LD);return[r.n,r.win,r.avg,r.A,r.B]});
const fam=(L,dir,en)=>{const R=RS.scan(L,dir,{fund:1,minA:1,only:t=>t.en===en});return[R.length,R.filter(x=>x.a.avg>0&&x.b.n&&x.b.avg>0).length,R.filter(x=>x.a.avg<0&&x.b.n&&x.b.avg<0).length]};
o.fam_sm_dip=fam(sm,1,'dip10');o.fam_fut_brk=fam(fu,1,'brk');o.fam_all_now=fam(E,1,'now');o.fam_spot=['now','dip10','dip5','h24','brk'].map(en=>fam(sp,1,en));o.fam_brk30=['now','dip10','dip5','h24','brk'].map(en=>fam(bk,1,en));
const R=RS.scan(E,1,{fund:1}),N=R.filter(x=>x.id.startsWith('L|now'));
o.scanL={n:R.length,posA:R.filter(x=>x.a.avg>0).length,posB:R.filter(x=>x.b.avg>0).length,both:R.filter(x=>x.a.avg>0&&x.b.avg>0).length,mA:p(RS.mean(R.map(x=>x.a.avg))/100),mB:p(RS.mean(R.map(x=>x.b.avg))/100),nowN:N.length,nowA:N.filter(x=>x.a.avg>0).length,nowB:N.filter(x=>x.b.avg>0).length};
const c0=RS.gst(E,L0,{});o.all_now_cost={n:c0.n,win:c0.win,avg:c0.avg,tWk:c0.tWk,mo:c0.mo,A:c0.A,B:c0.B};
return o};
/* 미리 담기 목록 15가지와 크기별 급등 확률 */
RS.rPP=function(){const p=v=>Math.round(v*1e4)/100,c=RS.P.c,N=RS.P.n,sd=Math.round(RS.SPLIT/864e5),o={};
const rx=/(-?[\d.]+|NaN)\(t(-?[\d.]+|NaN); 앞(-?[\d.]+|NaN) 뒤(-?[\d.]+|NaN)\)/g;
o.pp=RS.PPL.map(([nm,cond])=>{const L=RS.pp2(nm,cond).split('\n'),hd=L[0].match(/: (\d+)일, 하루 ([\d.]+)개/),g=l=>[...l.matchAll(rx)].map(m=>[+m[1],+m[2],+m[3],+m[4]]),a=g(L[0]),b=g(L[1]),d=g(L[3]);
 return{nd:+hd[1],pd:+hd[2],pm7:a[0],hold:b[0],PS:d[0],ex:d[1],hedge:d[2],win:d[3][0],stp:d[4][0],sold:d[5][0],pxg:d[6][0]}});
RS._bd();const Q=[0,0,0,0,0].map(()=>[]),QD=[0,0,0,0,0].map(()=>[]);
for(const [d,rows] of RS.byDay){const R=rows.filter(r=>isFinite(c.tv30[r])&&isFinite(c.pm7[r]));if(R.length<50)continue;R.sort((x,y)=>c.tv30[x]-c.tv30[y]);const n=R.length;
 for(let q=0;q<5;q++){const G=R.slice(Math.floor(n*q/5),Math.floor(n*(q+1)/5));Q[q].push(RS.mean(G.map(r=>c.pm7[r])));QD[q].push(RS.mean(G.map(r=>c.tv30[r])))}}
o.szq=Q.map(a=>p(RS.mean(a)));o.szqTv=QD.map(a=>Math.round(RS.med(a)));
const d0=RS.byDay[200][1],s1=[...d0].sort((x,y)=>c.tv1[y]-c.tv1[x]),s30=[...d0].sort((x,y)=>c.tv30[y]-c.tv30[x]);
o.rk={tv1:[c.tvrk[s1[0]],c.tvrk[s1[1]],c.tvrk[s1[49]]],tv30:[c.tvrk[s30[0]],c.tvrk[s30[1]],c.tvrk[s30[49]]]};
return o};
/* 급등 준비 화면 조건을 그 화면 범위(거래대금 상위 K개)에서: 모아 센 값. 그리고 후보 세 가지의 쏠림 점검 */
RS.rScope=function(){const p=v=>Math.round(v*1e4)/100,c=RS.P.c,N=RS.P.n,sd=Math.round(RS.SPLIT/864e5),o={},m=RS.mean;
const scope=K=>{const R=[];for(let r=0;r<N;r++)if(c.tvrk[r]<=K&&isFinite(c.pm3[r]))R.push(r);
 const st=(nm,f)=>{const Y=[],Z=[];for(const r of R){const v=f(r);if(v===null)continue;(v?Y:Z).push(r)}const pr=(G,k,fl)=>{const g=fl?G.filter(fl):G;return g.length?p(m(g.map(r=>c[k][r]))):null},a=r=>c.day[r]<sd,b=r=>c.day[r]>=sd;
  const ret=(G,k)=>{const g=G.filter(r=>isFinite(c[k][r]));return g.length?p(m(g.map(r=>c[k][r]))):null};
  return{nY:Y.length,nN:Z.length,pm3:[pr(Y,'pm3'),pr(Z,'pm3')],pm3A:[pr(Y,'pm3',a),pr(Z,'pm3',a)],pm3B:[pr(Y,'pm3',b),pr(Z,'pm3',b)],pm7:[pr(Y.filter(r=>isFinite(c.pm7[r])),'pm7'),pr(Z.filter(r=>isFinite(c.pm7[r])),'pm7')],f3:[ret(Y,'f3'),ret(Z,'f3')],f7:[ret(Y,'f7'),ret(Z,'f7')]}};
 const fin=(...k)=>r=>k.every(x=>isFinite(c[x][r]));
 const out={n:R.length,cvd:st('cvd',r=>isFinite(c.fcv1[r])&&isFinite(c.fcv4[r])?(c.fcv1[r]>0&&c.fcv4[r]>0):null),fneg:st('f',r=>isFinite(c.f8[r])?c.f8[r]<0:null),low:st('low',r=>isFinite(c.pos48[r])?c.pos48[r]<=.4:null),oi:st('oi',r=>isFinite(c.oi1[r])?(Math.abs(c.r1[r])<=.03&&c.oi1[r]>=.08):null)};
 const cnt=[[],[],[],[]];for(const r of R){if(!isFinite(c.fcv1[r])||!isFinite(c.fcv4[r])||!isFinite(c.f8[r])||!isFinite(c.pos48[r]))continue;cnt[(c.f8[r]<0)+(c.fcv1[r]>0&&c.fcv4[r]>0)+(c.pos48[r]<=.4)].push(r)}
 out.cnt=cnt.map(G=>[G.length,G.length?p(m(G.map(r=>c.pm3[r]))):null]);return out};
o.t50=scope(50);const t30=scope(30),t80=scope(80);o.t30={n:t30.n,cvd:t30.cvd.pm3,fneg:t30.fneg.pm3,low:t30.low.pm3,cnt:t30.cnt};o.t80={n:t80.n,cvd:t80.cvd.pm3,fneg:t80.fneg.pm3,low:t80.low.pm3,cnt:t80.cnt};
const k=RS.TI['S|pk10|0.15|0|48'],bs=RS.EV20.filter(e=>e.ld==='spot');
const ex=(L,id,d)=>{const X=RS.gvals(L,id,{fund:1}).map(x=>({v:x.v,s:x.e.sym,br:x.e.br}));const V=X.map(x=>x.v).sort((a,b)=>b-a);const coins=new Set(X.map(x=>x.s)).size;const by={};for(const x of X)by[x.s]=(by[x.s]||0)+1;const mx=Math.max(...Object.values(by));
 const rg=[X.filter(x=>x.br<=-.1),X.filter(x=>x.br>-.1&&x.br<.1),X.filter(x=>x.br>=.1)].map(G=>[G.length,G.length?p(m(G.map(x=>x.v))):null]);
 return{n:X.length,coins,maxPerCoin:mx,ex5:p(m(V.slice(5))),ex10:p(m(V.slice(10))),best:p(V[0]),rg}};
o.x_bs=ex(bs,'S|pk10|0.15|0|48');o.x_sm=ex(RS.EV.filter(e=>e.r24<.1),'L|dip10|0.1|0.2|72');o.x_fut=ex(RS.EV.filter(e=>e.ld==='fut'),'L|brk|0.1|0.2|48');
return o};
/* 같은 조건을 같은 날 안에서 비교(조건 맞은 코인 − 안 맞은 코인의 날짜 평균). all50=상위 50 전체, np50=그중 최근 3일 급등 신호가 없던 코인만 */
RS.rCond=function(){const p=v=>Math.round(v*1e4)/100,c=RS.P.c,sd=Math.round(RS.SPLIT/864e5),o={},m=RS.mean,ts=RS.tstat,r1=v=>Math.round(v*100)/100;RS._bd();
const conds={cvd:r=>isFinite(c.fcv1[r])&&isFinite(c.fcv4[r])?(c.fcv1[r]>0&&c.fcv4[r]>0):null,fneg:r=>isFinite(c.f8[r])?c.f8[r]<0:null,low:r=>isFinite(c.pos48[r])?c.pos48[r]<=.4:null,oi:r=>isFinite(c.oi1[r])?(Math.abs(c.r1[r])<=.03&&c.oi1[r]>=.08):null,
 two:r=>{if(!isFinite(c.fcv1[r])||!isFinite(c.fcv4[r])||!isFinite(c.f8[r])||!isFinite(c.pos48[r]))return null;return((c.f8[r]<0)+(c.fcv1[r]>0&&c.fcv4[r]>0)+(c.pos48[r]<=.4))>=2}};
const run=(K,noPump)=>{const res={};for(const nm in conds){const f=conds[nm];const D={pm3:[],pm7:[],f3:[],f7:[],h3:[],h7:[]},lv={y:[],n:[]};let nY=0,nN=0,sY=0,sN=0;
  for(const [d,rows] of RS.byDay){const R=rows.filter(r=>c.tvrk[r]<=K&&(!noPump||c.inPump[r]===0));const Y=[],Z=[];for(const r of R){const v=f(r);if(v===null)continue;(v?Y:Z).push(r)}
   const add=(k,yk,sub)=>{const y=Y.filter(r=>isFinite(c[yk][r])&&(!sub||isFinite(c[sub][r]))),z=Z.filter(r=>isFinite(c[yk][r])&&(!sub||isFinite(c[sub][r])));if(y.length>=1&&z.length>=3){const val=r=>c[yk][r]-(sub?c[sub][r]:0);D[k].push({d,v:m(y.map(val))-m(z.map(val))})}};
   add('pm3','pm3');add('pm7','pm7');add('f3','f3');add('f7','f7');add('h3','f3','fd3');add('h7','f7','fd7');
   const y3=Y.filter(r=>isFinite(c.pm3[r])),z3=Z.filter(r=>isFinite(c.pm3[r]));nY+=y3.length;nN+=z3.length;for(const r of y3)sY+=c.pm3[r];for(const r of z3)sN+=c.pm3[r]}
  const g=(k)=>{const A=D[k];return[p(m(A.map(x=>x.v))),r1(ts(A.map(x=>x.v))),p(m(A.filter(x=>x.d<sd).map(x=>x.v))),p(m(A.filter(x=>x.d>=sd).map(x=>x.v))),A.length]};
  res[nm]={nY,nN,pool:[p(sY/nY),p(sN/nN)],pm3:g('pm3'),pm7:g('pm7'),f3:g('f3'),f7:g('f7'),h3:g('h3'),h7:g('h7')}}return res};
o.all50=run(50,false);o.np50=run(50,true);
return o};
/* CVD 조건이 맞은 코인의 수익: 평균이 몇 개의 폭등에 끌려가는지 보려고 중앙값·±50% 자른 평균·이긴 비율을 같이 냄. 각 칸 [평균, 중앙값, 자른 평균, 플러스 비율] */
RS.rCvd=function(){const p=v=>Math.round(v*1e4)/100,c=RS.P.c,sd=Math.round(RS.SPLIT/864e5),o={},m=RS.mean,md=RS.med,r1=v=>Math.round(v*100)/100;RS._bd();const C=.0015;
const cvd=r=>isFinite(c.fcv1[r])&&isFinite(c.fcv4[r])?(c.fcv1[r]>0&&c.fcv4[r]>0):null;
const run=(K,noPump)=>{const Y=[],Z=[];
 for(const [d,rows] of RS.byDay){const R=rows.filter(r=>c.tvrk[r]<=K&&(!noPump||c.inPump[r]===0)&&isFinite(c.f7[r])&&isFinite(c.fd7[r])&&isFinite(c.f3[r])&&isFinite(c.PS[r])&&isFinite(c.PSf[r]));if(R.length<10)continue;
  const a7=m(R.map(r=>c.f7[r]-c.fd7[r])),a3=m(R.map(r=>c.f3[r])),aps=m(R.map(r=>c.PS[r]-c.PSf[r]));
  for(const r of R){const v=cvd(r);if(v===null)continue;(v?Y:Z).push({d,x7:c.f7[r]-c.fd7[r]-a7,x3:c.f3[r]-a3,ps:c.PS[r]-c.PSf[r]-C,xps:c.PS[r]-c.PSf[r]-aps,raw7:c.f7[r]-c.fd7[r]-C,coin:c.coin[r]})}}
 const w=v=>Math.max(-.5,Math.min(.5,v));
 const st=(G,k)=>{const a=G.filter(x=>x.d<sd),b=G.filter(x=>x.d>=sd),f=g=>g.length?[p(m(g.map(x=>x[k]))),p(md(g.map(x=>x[k]))),p(m(g.map(x=>w(x[k])))),Math.round(g.filter(x=>x[k]>0).length/g.length*100)]:null;return{all:f(G),A:f(a),B:f(b)}};
 const top=[...Y].sort((x,y)=>y.x7-x.x7).slice(0,8).map(x=>RS.syms[x.coin].replace('USDT','')+':'+Math.round(x.x7*100)+'@'+new Date(x.d*864e5).toISOString().slice(5,10));
 return{nY:Y.length,nN:Z.length,coinsY:new Set(Y.map(x=>x.coin)).size,Y:{x7:st(Y,'x7'),x3:st(Y,'x3'),ps:st(Y,'ps'),xps:st(Y,'xps'),raw7:st(Y,'raw7')},Z:{x7:st(Z,'x7'),ps:st(Z,'ps'),raw7:st(Z,'raw7')},top}};
o.np50=run(50,true);const a=run(80,true);o.np80={nY:a.nY,x7:a.Y.x7,ps:a.Y.ps,xps:a.Y.xps};const b=run(999,true);o.npAll={nY:b.nY,x7:b.Y.x7,ps:b.Y.ps,xps:b.Y.xps};
return o};
/* 검산용 간단 합: JSON 글자열을 31진 누적 */
RS.ck=o=>{const s=typeof o==='string'?o:JSON.stringify(o);let h=0;for(let i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))%1000000007;return h};
/* 연구 화면 표에 들어가는 값만 추림 */
RS.tables=function(){const ev=RS.rEv(),sh=RS.rShort(),lg=RS.rLong(),pp=RS.rPP(),sc=RS.rScope(),cd=RS.rCond(),cv=RS.rCvd(),p=r2,m=RS.mean;
  const E=k=>{const x=ev[k];return[x.n,x.dn,x.med72,x.d1,x.d3,x.d7,x.d3A,x.d3B,x.up20,x.dn10]};
  const T=x=>[x.sig,x.n,x.win,x.pre,x.fnd,x.avg,x.med,x.pf,x.stop,x.mo,x.A,x.nA,x.B,x.nB];
  const Pp=i=>{const x=pp.pp[i];return[x.pd,x.pm7[0],x.pm7[2],x.pm7[3],x.PS[0],x.PS[2],x.PS[3],x.ex[0],x.ex[2],x.ex[3],x.stp,x.sold,x.pxg,x.nd]};
  const pick=(o,ks)=>Object.fromEntries(ks.map(k=>[k,T(o[k])]));
  const hp=[0,1,2,3].map(i=>p(m(RS.EV.filter(e=>e.oh[i]!=null&&e.boh[i]!=null).map(e=>e.oh[i]-e.boh[i]))));
  const k=RS.TI['S|pk10|0.15|0|48'];let ark=null;for(const e of RS.EV){const G=e.G;if(!G||!isFinite(G.f[k])||!isFinite(G.gv[k]))continue;if(!ark||G.f[k]<ark.G.f[k])ark=e}
  const cn=x=>[x.nY,x.pool[0],x.pool[1],x.pm3[0],x.pm3[1],x.pm3[2],x.pm3[3]];
  return{
   ev:{base:[ev.base.n3,ev.base.dn,ev.base.med72,ev.base.d1[0],ev.base.d3[0],ev.base.d7[0],ev.base.d3[1],ev.base.d3[2]],all:E('all'),spot:E('spot'),fut:E('fut'),sm:E('sm'),big:E('big'),bigspot:E('bigspot'),brk:E('brk'),r40:[ev.r40.n,ev.r40.d7,ev.r40.d7A,ev.r40.d7B,ev.r40.med7]},
   sh:pick(sh,['all_now','all_pk','spot_pk','fut_pk','futneg_pk','big_pk','bs_pk','bs_now','bs_wide','bs_hedge','bs_stress','bns_pk']),
   lg:pick(lg,['all_now','all_h24','all_brk','all_dip','spot_now','brk30_now','big_now','fut_now','sm_now','sm_dip','sm_stress','fut_brk','fut_brk_stress','fut_h24']),
   pp:[0,8,2,4,6,5,9,10,11,13,12,14,7].map(Pp),
   nt:{hp,base7:[ev.base.up25_7,ev.base.dn10_7],fund:[sh.fundS.n,sh.fundS.mean,sh.fundS.med,sh.fundS.p5,sh.fundS.p1,sh.fundS.min,sh.fundS.lt1],
    ark:[ark.sym,new Date(ark.t+ark.G.eo[k]*H).toISOString().slice(0,13),p(ark.G.gv[k]),p(ark.G.f[k]),p(ark.G.gv[k]-.0015+ark.G.f[k]),ark.G.why[k]],
    scanS:[sh.scanS.n,sh.scanS.posA,sh.scanS.posB,sh.scanS.both,sh.scanS.top20t,r1(sh.scanS.mA),r1(sh.scanS.mB)],scanL:[lg.scanL.n,lg.scanL.posA,lg.scanL.posB,lg.scanL.both,lg.scanL.mA,lg.scanL.mB,lg.scanL.nowN,lg.scanL.nowA,lg.scanL.nowB],
    fam:{bs:sh.fam_bs_pk,sm:lg.fam_sm_dip,fut:lg.fam_fut_brk,now:lg.fam_all_now,spot:lg.fam_spot.reduce((s,x)=>s+x[1],0),brk30:lg.fam_brk30.reduce((s,x)=>s+x[1],0)},
    nowCost:[lg.all_now_cost.win,lg.all_now_cost.avg,lg.all_now_cost.mo],bs_cut:sh.bs_cut,bs_sz:sh.bs_sz,spot_bins:sh.spot_bins,dip_bins:lg.dip_bins,sm_breg:lg.sm_breg,
    x:{bs:[sc.x_bs.coins,sc.x_bs.ex5,sc.x_bs.ex10,sc.x_bs.best],sm:[sc.x_sm.coins,sc.x_sm.ex5,sc.x_sm.ex10,sc.x_sm.best],fut:[sc.x_fut.coins,sc.x_fut.ex5,sc.x_fut.ex10,sc.x_fut.best]},bs_rg:sc.x_bs.rg,szq:pp.szq,
    np50:{n:cd.np50.cvd.nY+cd.np50.cvd.nN,cvd:cn(cd.np50.cvd),fneg:cn(cd.np50.fneg),low:cn(cd.np50.low),oi:cn(cd.np50.oi),two:cn(cd.np50.two)},
    cvd:{n:cv.np50.nY,ps:cv.np50.Y.ps,raw7:cv.np50.Y.raw7,top:cv.np50.top}}}};
RS._h3=[RS.prep,RS.pp2,row,RS.rEv,RS.rShort,RS.rLong,RS.rPP,RS.rScope,RS.rCond,RS.rCvd,RS.ck,RS.tables,pht,...RS.PPL.map(x=>x[1])];RS.ok3=1;
})();
