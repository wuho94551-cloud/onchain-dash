/* 급등 뒤 반등 숏 v1 · 급등 후보 점수 v1 (TradingView 지표를 그대로 옮김). 화면은 surge.html. 위쪽은 계산만, 아래쪽은 시세를 받아 알리고 기록해요 */
const SURGE=(()=>{
const DAY=864e5,HOUR=36e5,na=Number.isNaN;
/* ---- 점수: 작은 결정나무 40개. 숫자는 지표에서 옮긴 그대로라 손으로 바꾸지 않아요 ---- */
function trees(f){const{fAge,fR3,fR7,fR14,fR30,fR90,fRng,fVol,fDD,fCorr,fBeta,fQch,fLq}=f;let z=0;
  z += (fAge <= 422.5 ? (fR3 <= 0.1334199831 ? (fR30 <= 0.124811525 ? (fRng <= 0.6465304813 ? -2.51132 : (fCorr <= 0.4103311134 ? -2.38795 : -2.47788)) : (fRng <= 0.8635820478 ? -2.44059 : -2.32986)) : -2.60770) : (fR30 <= 0.06767943261 ? -2.56534 : -2.52783));
  z += (fAge <= 463.5 ? (fVol <= 0.07758487878 ? (fDD <= -0.8378520726 ? 0.09620 : ((na(fR90) ? false : fR90 <= 0.04433505151) ? -0.01157 : 0.03466)) : 0.09267) : (fDD <= -0.8223423794 ? 0.08063 : (fQch <= 0.5450289482 ? -0.04888 : ((na(fR90) ? true : fR90 <= 0.04433505151) ? -0.02143 : 0.04670))));
  z += (fAge <= 484.5 ? (fDD <= -0.8561575414 ? 0.11364 : ((na(fR90) ? true : fR90 <= 0.2606179129) ? (fCorr <= 0.4651740098 ? 0.04787 : (fDD <= -0.6871739544 ? 0.01341 : -0.02391)) : 0.07514)) : (fQch <= 0.5450289482 ? (fDD <= -0.7744702502 ? 0.01505 : -0.05014) : 0.00980));
  z += (fDD <= -0.8378520726 ? (fRng <= 0.5188413521 ? 0.01624 : 0.11303) : ((na(fR90) ? false : fR90 <= 0.1996234078) ? (fDD <= -0.7343264942 ? 0.00774 : (fR14 <= 0.05927414566 ? -0.04153 : -0.00242)) : (fCorr <= 0.5732974962 ? 0.05160 : (fR30 <= 1.000000018e-35 ? -0.01963 : 0.02290))));
  z += (fAge <= 484.5 ? (fR3 <= 0.1334199831 ? (fVol <= 0.05583305863 ? -0.00030 : (fAge <= 237.5 ? (fLq <= 16.89742508 ? 0.11454 : 0.04889) : 0.03085)) : -0.09158) : (fQch <= 0.5450289482 ? -0.03889 : (fR3 <= 0.1334199831 ? 0.02135 : -0.07862)));
  z += (fR3 <= 0.1534017133 ? (fRng <= 0.5188413521 ? ((na(fR90) ? false : fR90 <= 0.06764636222) ? -0.02942 : 0.00634) : (fCorr <= 0.5732974962 ? (fRng <= 1.672176061 ? 0.04598 : 0.12749) : ((na(fR90) ? false : fR90 <= -1.171988939) ? 0.10886 : (fR30 <= -1.000000018e-35 ? -0.02291 : 0.03792)))) : -0.10098);
  z += (fVol <= 0.07136958093 ? (fR14 <= 0.08624533433 ? ((na(fR90) ? true : fR90 <= -0.7197187559) ? ((na(fR90) ? false : fR90 <= -1.37128982) ? 0.08492 : 0.00439) : -0.03197) : ((na(fR90) ? false : fR90 <= 0.04433505151) ? -0.00482 : 0.03756)) : (fR14 <= -0.5048456072 ? 0.09461 : ((na(fR90) ? true : fR90 <= 0.4153951685) ? 0.01753 : 0.05523)));
  z += (fR3 <= 0.1334199831 ? (fDD <= -0.8223423794 ? (fRng <= 0.5188413521 ? 0.02330 : 0.08821) : (fCorr <= 0.5624364162 ? (fRng <= 0.3260692841 ? -0.02548 : (fR7 <= 0.03966026716 ? 0.02169 : 0.06541)) : (fR7 <= 0.04519186701 ? -0.02766 : 0.00751))) : -0.08750);
  z += (fAge <= 384.5 ? (fR3 <= 0.1534017133 ? (fVol <= 0.0507858418 ? -0.00582 : (fBeta <= 1.089243837 ? 0.09274 : (fDD <= -0.7967157094 ? 0.07216 : 0.00596))) : -0.09386) : (fDD <= -0.8223423794 ? 0.04024 : (fR30 <= 0.05509915911 ? -0.03577 : -0.00413)));
  z += (fR3 <= 0.1534017133 ? (fR14 <= 0.1417429903 ? ((na(fR90) ? false : fR90 <= -1.171988939) ? 0.06693 : (fVol <= 0.07524554632 ? ((na(fR90) ? false : fR90 <= 0.02196605199) ? ((na(fR90) ? true : fR90 <= -0.7599062246) ? 0.00578 : -0.03086) : -0.00201) : (fLq <= 17.39111304 ? 0.04399 : -0.00326))) : 0.04490) : -0.09838);
  z += (fR3 <= 0.1534017133 ? (fVol <= 0.05235269748 ? (fR7 <= 0.02408164896 ? (fDD <= -0.6602483305 ? -0.00312 : -0.03535) : 0.00485) : (fR30 <= -0.1228522721 ? (fDD <= -0.7640618596 ? 0.03771 : -0.02479) : (fLq <= 18.04682952 ? 0.04882 : 0.01322))) : -0.09713);
  z += (fR3 <= 0.1334199831 ? (fAge <= 849.5 ? (fR14 <= 0.05095743067 ? (fR14 <= -0.3304096943 ? 0.04359 : (fLq <= 15.57638518 ? (fAge <= 169.5 ? 0.05524 : 0.00302) : -0.01066)) : 0.03521) : (fQch <= 0.7710638503 ? -0.03861 : 0.02912)) : -0.08170);
  z += (fR3 <= 0.1534017133 ? (fAge <= 484.5 ? (fBeta <= 0.7932035813 ? (fRng <= 0.2800327592 ? -0.01032 : 0.06440) : 0.00630) : (fQch <= 0.2454323681 ? -0.03127 : ((na(fR90) ? true : fR90 <= 0.06764636222) ? -0.01133 : (fBeta <= 1.560804258 ? 0.05881 : -0.02823)))) : -0.09482);
  z += (fR3 <= 0.1534017133 ? (fVol <= 0.04539678414 ? -0.01827 : (fBeta <= 1.027697518 ? (fQch <= -0.08642927904 ? 0.01425 : 0.05524) : (fDD <= -0.7967157094 ? 0.04319 : ((na(fR90) ? false : fR90 <= -0.04399665357) ? -0.02417 : (fQch <= 0.1612304045 ? -0.00915 : 0.02651))))) : -0.09376);
  z += (fR3 <= 0.1534017133 ? (fAge <= 384.5 ? ((na(fR90) ? true : fR90 <= 0.2606179129) ? (fDD <= -0.7537108749 ? 0.03238 : (fCorr <= 0.6839410652 ? 0.01146 : -0.02713)) : 0.04280) : (fDD <= -0.8378520726 ? 0.04317 : (fR7 <= 0.06937378143 ? -0.02423 : 0.01065))) : -0.09264);
  z += (fAge <= 529.5 ? (fBeta <= 1.089243837 ? ((na(fR90) ? true : fR90 <= 0.1710765857) ? 0.01573 : 0.05245) : ((na(fR90) ? false : fR90 <= -1.171988939) ? 0.04140 : ((na(fR90) ? false : fR90 <= 0.596411122) ? -0.01047 : 0.02127))) : (fQch <= 0.5450289482 ? ((na(fR90) ? true : fR90 <= -0.6822090052) ? 0.00466 : -0.03096) : 0.00439));
  z += (fR3 <= 0.1534017133 ? (fRng <= 0.3347887963 ? (fDD <= -0.633621123 ? 0.00378 : -0.03196) : (fAge <= 237.5 ? (fLq <= 17.0295869 ? 0.04313 : 0.00463) : (fR30 <= 0.03232821582 ? (fDD <= -0.8561575414 ? 0.03581 : -0.01696) : 0.01584))) : -0.09163);
  z += (fR3 <= 0.1334199831 ? (fR30 <= 0.04365119821 ? (fDD <= -0.6693528094 ? (fBeta <= 1.690681943 ? 0.00393 : 0.03597) : ((na(fR90) ? false : fR90 <= -0.08706519887) ? -0.03672 : -0.01021)) : (fBeta <= 1.347295144 ? ((na(fR90) ? false : fR90 <= 0.04433505151) ? 0.01080 : 0.04669) : -0.00393)) : -0.07155);
  z += (fAge <= 884.5 ? (fBeta <= 0.9376947565 ? 0.02280 : (fDD <= -0.8805221089 ? 0.03696 : (fQch <= -0.3475086718 ? -0.02052 : 0.00242))) : (fR14 <= 0.170510011 ? -0.03182 : (fCorr <= 0.6990097632 ? (fCorr <= 0.5250240185 ? 0.01391 : 0.09397) : -0.02698)));
  z += (fR14 <= 0.02813924075 ? (fDD <= -0.5876269659 ? 0.00208 : ((na(fR90) ? false : fR90 <= 0.02196605199) ? -0.04219 : -0.00625)) : (fBeta <= 1.372562074 ? (fLq <= 16.96345197 ? (fDD <= -0.3496246805 ? 0.01605 : (fCorr <= 0.4968232281 ? 0.02848 : 0.11648)) : 0.00408) : -0.00479));
  z += (fAge <= 195.5 ? 0.01701 : (fDD <= -0.7967157094 ? 0.02000 : ((na(fR90) ? true : fR90 <= 0.02196605199) ? (fDD <= -0.6063894158 ? -0.00856 : -0.03362) : (fBeta <= 1.422112271 ? (fCorr <= 0.4968232281 ? -0.00141 : (fR14 <= 0.05927414566 ? 0.00732 : 0.05989)) : -0.01904))));
  z += (fAge <= 884.5 ? (fLq <= 16.96345197 ? (fVol <= 0.09553562926 ? (fR14 <= 0.02813924075 ? (fVol <= 0.04770583853 ? -0.01559 : 0.00838) : 0.01872) : (fDD <= -0.5047646016 ? 0.03020 : 0.09552)) : -0.00786) : (fR14 <= 0.170510011 ? -0.02775 : 0.01699));
  z += (fR3 <= 0.1534017133 ? (fRng <= 0.2608452844 ? -0.02747 : (fBeta <= 1.027697518 ? 0.02069 : ((na(fR90) ? true : fR90 <= 0.9919910465) ? ((na(fR90) ? false : fR90 <= -1.171988939) ? 0.03318 : (fLq <= 16.11984796 ? ((na(fR90) ? false : fR90 <= -0.06576318682) ? -0.00561 : 0.03268) : -0.01319)) : 0.05011))) : -0.08976);
  z += (fAge <= 884.5 ? (fRng <= 2.120923033 ? (fQch <= -0.2333352792 ? -0.00622 : (fRng <= 0.2402859161 ? -0.02109 : 0.01136)) : 0.04271) : (fQch <= 0.6472785142 ? -0.02446 : ((na(fR90) ? true : fR90 <= 1.000000018e-35) ? -0.01785 : (fCorr <= 0.388995678 ? -0.01315 : 0.07143))));
  z += (fR3 <= 0.1534017133 ? (fR14 <= 0.2925265161 ? (fAge <= 884.5 ? (fR30 <= -0.1695409197 ? (fR14 <= -0.3304096943 ? 0.02027 : (fLq <= 15.85266791 ? 0.00665 : -0.03011)) : 0.01096) : (fLq <= 16.76607028 ? 0.00081 : -0.03781)) : 0.03521) : -0.08870);
  z += (fR3 <= 0.1334199831 ? (fRng <= 0.2608452844 ? -0.02379 : (fQch <= -0.1701070323 ? (fR30 <= 0.1408647875 ? (fDD <= -0.6602483305 ? 0.00292 : -0.02673) : 0.02951) : (fCorr <= 0.7063771753 ? 0.01956 : (fDD <= -0.7744702502 ? 0.02883 : -0.01189)))) : -0.06891);
  z += ((na(fR90) ? false : fR90 <= 0.04433505151) ? ((na(fR90) ? true : fR90 <= -0.6479106418) ? 0.01116 : -0.01891) : (fLq <= 16.96345197 ? (fBeta <= 1.232907937 ? (fCorr <= 0.3665019925 ? 0.01109 : 0.05124) : (fBeta <= 2.586929879 ? -0.00577 : 0.06581)) : ((na(fR90) ? true : fR90 <= 0.596411122) ? -0.01433 : 0.01781)));
  z += (fR3 <= 0.1534017133 ? (fR14 <= 0.02813924075 ? (fR3 <= -0.08766245909 ? ((na(fR90) ? false : fR90 <= -0.08706519887) ? 0.00047 : (fCorr <= 0.4968232281 ? 0.00974 : 0.06306)) : -0.01404) : (fBeta <= 1.277895297 ? 0.02087 : ((na(fR90) ? false : fR90 <= -0.5852945257) ? 0.03707 : -0.00588))) : -0.08644);
  z += (fR3 <= 0.1534017133 ? ((na(fR90) ? true : fR90 <= 0.9919910465) ? (fDD <= -0.7343264942 ? 0.01234 : (fCorr <= 0.6990097632 ? (fQch <= -0.149178975 ? (fAge <= 484.5 ? -0.00030 : -0.03518) : 0.00740) : ((na(fR90) ? true : fR90 <= -0.1699928469) ? -0.02798 : -0.00819))) : 0.03693) : -0.08518);
  z += (fLq <= 16.89742508 ? (fVol <= 0.09553562926 ? (fDD <= -0.7744702502 ? 0.01845 : (fDD <= -0.3164352052 ? -0.00917 : (fBeta <= 1.372562074 ? (fBeta <= 0.6141677023 ? 0.00109 : 0.05201) : -0.01801))) : 0.03382) : (fR7 <= -0.371344038 ? 0.03107 : -0.01275));
  z += (fLq <= 16.96345197 ? (fBeta <= 0.7932035813 ? 0.02139 : (fR14 <= 0.08624533433 ? (fDD <= -0.6602483305 ? (fBeta <= 1.655652792 ? -0.00226 : 0.02646) : -0.01514) : (fR30 <= 0.1976524711 ? 0.03108 : -0.00444))) : (fAge <= 529.5 ? -0.00262 : -0.02374));
  z += (fR3 <= 0.1334199831 ? (fRng <= 0.1889607773 ? -0.04287 : (fR30 <= -0.1695409197 ? (fR30 <= -0.6274502336 ? 0.02571 : (fCorr <= 0.3411807394 ? 0.01859 : -0.01836)) : (fVol <= 0.04770583853 ? (fVol <= 0.03466351444 ? 0.01629 : -0.00804) : 0.01460))) : -0.06316);
  z += (fR3 <= 0.1534017133 ? (fRng <= 1.258049608 ? (fLq <= 18.86874923 ? (fDD <= -0.3164352052 ? (fDD <= -0.6156096232 ? 0.00509 : (fR3 <= -0.08160743125 ? 0.01627 : -0.01613)) : (fBeta <= 1.300183618 ? 0.02887 : -0.00987)) : -0.02644) : 0.02102) : -0.08248);
  z += (fRng <= 0.1889607773 ? -0.03890 : (fR30 <= -0.1825926377 ? (fLq <= 15.91941545 ? 0.00924 : ((na(fR90) ? false : fR90 <= -1.171988939) ? 0.01294 : -0.02460)) : (fBeta <= 1.191169845 ? (fLq <= 19.04301592 ? 0.01642 : -0.02091) : ((na(fR90) ? false : fR90 <= -0.7599062246) ? 0.03260 : -0.00639))));
  z += (fR3 <= 0.1534017133 ? (fRng <= 0.1889607773 ? -0.03459 : (fLq <= 16.83153175 ? (fQch <= -0.4854369438 ? -0.00805 : (fRng <= 0.3799784719 ? -0.00055 : 0.01628)) : (fR30 <= -0.1459870732 ? (fR3 <= -0.1104672886 ? 0.01620 : -0.02780) : 0.00182))) : -0.08145);
  z += (fR3 <= 0.1334199831 ? (fRng <= 0.2608452844 ? -0.01726 : (fR30 <= -0.1825926377 ? ((na(fR90) ? true : fR90 <= -1.058789905) ? 0.01297 : (fCorr <= 0.388995678 ? 0.01823 : -0.01924)) : (fR14 <= -0.04955667486 ? -0.00274 : (fCorr <= 0.4483262065 ? 0.00088 : 0.02285)))) : -0.05806);
  z += (fLq <= 18.86874923 ? (fR30 <= -0.2226423727 ? (fDD <= -0.64253078 ? (fRng <= 1.002909366 ? -0.01006 : 0.02035) : -0.03118) : (fRng <= 0.2041758206 ? -0.02599 : (fCorr <= 0.4968232281 ? -0.00052 : ((na(fR90) ? false : fR90 <= -0.06576318682) ? 0.00143 : 0.02873)))) : -0.02096);
  z += (fLq <= 16.76607028 ? (fAge <= 182.5 ? (fVol <= 0.0507858418 ? -0.00807 : (fLq <= 15.91941545 ? (fDD <= -0.7967157094 ? 0.00810 : 0.06806) : 0.00916)) : (fR7 <= 0.03966026716 ? -0.00709 : 0.01038)) : (fAge <= 784.5 ? -0.00185 : -0.02280));
  z += (fR14 <= -0.3667109428 ? 0.02222 : (fLq <= 18.86874923 ? (fVol <= 0.07524554632 ? (fDD <= -0.7744702502 ? 0.01163 : -0.00640) : (fDD <= -0.5159187007 ? 0.00123 : (fLq <= 17.82858938 ? (fQch <= 0.7710638503 ? 0.06341 : 0.00670) : -0.00195))) : -0.02183));
  z += (fDD <= -0.8805221089 ? 0.02230 : (fDD <= -0.2981481668 ? (fRng <= 3.052792915 ? (fDD <= -0.6063894158 ? -0.00151 : (fBeta <= 1.372562074 ? -0.00575 : -0.02553)) : 0.03830) : (fBeta <= 1.232907937 ? (fCorr <= 0.4483262065 ? -0.00109 : 0.04663) : -0.01251)));
  return 100/(1+Math.exp(-z))}
const median=a=>{const s=[...a].sort((x,y)=>x-y),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const qv=b=>b.v*(b.h+b.l+b.c)/3;
/* D: 마감한 일봉 [{t,o,h,l,c,v}] 오래된 것부터(마지막 181개면 돼요). btc: Map(일봉 시각 → 종가). age: 상장 첫 일봉부터 마지막 마감 일봉까지 지난 날 */
function score(D,btc,age){const n=D.length;if(age<45||n<45)return null;
  const q=D.map(qv),c=D.map(b=>b.c),hi=k=>Math.max(...D.slice(-k).map(b=>b.h)),lo=k=>Math.min(...D.slice(-k).map(b=>b.l)),
    mom=k=>n>k?Math.log(c[n-1]/c[n-1-k]):NaN,a=[],b=[];
  for(let i=n-30;i<n;i++){const x=btc.get(D[i].t),y=btc.get(D[i-1].t);if(!x||!y)return null;a.push(Math.log(c[i]/c[i-1]));b.push(Math.log(x/y))}
  const ma=mean(a),mb=mean(b),va=mean(a.map(x=>(x-ma)**2)),vb=mean(b.map(x=>(x-mb)**2)),cv=mean(a.map((x,i)=>(x-ma)*(b[i]-mb)));
  const w30=hi(30)/lo(30)-1,mq=median(q.slice(-30));
  const f={fAge:age,fR3:mom(3),fR7:mom(7),fR14:mom(14),fR30:mom(30),fR90:mom(90),fDD:c[n-1]/hi(Math.min(n,180))-1,fRng:hi(20)/lo(20)-1,
    fVol:Math.sqrt(va),fBeta:cv/vb,fCorr:cv/Math.sqrt(va*vb),fLq:Math.log(mq),fQch:Math.log(mean(q.slice(-7))/median(q.slice(-37,-7)))};
  return{score:trees(f),w30,moved:w30>=.6,q30:mq}}
/* ---- 반등 숏 ---- */
const RB={R:.30,N:72,Q:5,PUMP:1.5,BELOW:24,AGE:240,MAXD:.5,HOLD:168,MAJOR:new Set('BTC ETH SOL XRP DOGE ADA AVAX LINK BNB LTC SUI NEAR AAVE UNI TRX BCH ZEC ENA HYPE INJ'.split(' '))};
/* 어제까지 본 평소 거래대금: 사흘 전까지 30일의 가운데 값. D는 마감한 일봉, 돌려주는 함수는 시각 → 값(모자라면 NaN) */
function usual(D){const at=new Map(D.map((b,i)=>[Math.floor(b.t/DAY),i]));return t=>{const d=Math.floor(t/DAY),i=at.get(d-3);return i!=null&&i>=29?median(D.slice(i-29,i+1).map(qv)):NaN}}
/* K: 1시간 봉(마지막은 아직 안 끝난 봉일 수 있어요). nc: 마감한 봉 수. med: usual(D). born: 상장 첫 일봉 시각 */
function rebound(K,nc,med,born){const n=K.length,at=[],sigs=[];let sum=0;
  for(let i=0;i<n;i++){const b=K[i],p=i?K[i-1].c:b.c,tr=Math.max(b.h-b.l,Math.abs(b.h-p),Math.abs(b.l-p));if(i<14){sum+=tr;at.push(i===13?sum/14:NaN)}else at.push((at[i-1]*13+tr)/14)}
  let act=false,used=false,L0=0,P=0,pk=0,ap=0,av=0,below=0,vw=NaN;
  const add=b=>{ap+=(b.h+b.l+b.c)/3*b.v;av+=b.v};
  for(let i=80;i<nc;i++){const b=K[i];
    if(!act){let lo=Infinity;for(let k=i-71;k<=i;k++)lo=Math.min(lo,K[k].l);
      if(b.c/lo-1>=RB.R){const m=med(b.t);let q=0;for(let k=i-23;k<=i;k++)q+=qv(K[k]);
        if(m>0&&q>=RB.Q*m){act=true;used=false;below=0;L0=lo;let so=i-71;for(let k=i-71;k<=i;k++)if(K[k].l<K[so].l)so=k;
          let po=so;for(let k=so;k<=i;k++)if(K[k].h>K[po].h)po=k;pk=po;P=K[po].h;ap=0;av=0;for(let k=po;k<i;k++)add(K[k])}}}
    if(!act)continue;
    if(b.h>P){P=b.h;pk=i;ap=0;av=0;add(b);below=0}else add(b);
    vw=av>0?ap/av:NaN;
    if(!used&&i>pk+3&&below>=RB.BELOW&&b.h>=vw&&b.c<vw&&b.c<b.o){used=true;let hb=b.h;for(let k=1;k<=Math.min(11,i-pk);k++)hb=Math.max(hb,K[i-k].h);
      const e=trade(K,i+1,hb+.25*at[i],at[i],P/L0-1,born);if(e)sigs.push({...e,sig:b.t+HOUR,pump:P/L0-1})}
    below=b.c<vw?below+1:0;
    if(i+1-pk>336||b.c<L0*.95)act=false}
  return{act,used,below,vw,peak:act?P:NaN,peakAt:act?K[pk].t:NaN,pump:act?P/L0-1:NaN,sigs}}
/* 신호 다음 봉 시가에 숏. 절반은 1배에서 덜고 손절을 진입가로, 나머지는 2배. 7일이 지나면 정리. 같은 봉에서 손절과 익절이 겹치면 손절로 쳐요 */
function trade(K,j,s,atr,pump,born){if(j>=K.length)return null;const b=K[j],e=b.o;let d=s-e;if(!(d>0))return null;if(d<atr){s=e+atr;d=atr}
  const age=Math.floor(b.t/DAY)-Math.floor(born/DAY);if(!(d/e<=RB.MAXD&&pump>=RB.PUMP&&age>=RB.AGE))return null;
  const o={t:b.t,e,sl:s,t1:e-d,t2:e-2*d,sp:d/e*100,half:false,out:null,R:null,end:null};let stop=s;
  for(let i=j;i<Math.min(j+RB.HOLD,K.length);i++){const x=K[i];
    if(x.h>=stop){o.out=o.half?'be':'stop';o.R=o.half?.5:-1;o.end=x.t;return o}
    if(!o.half){if(x.l<=o.t1){o.half=true;stop=e}}else if(x.l<=o.t2){o.out='tp';o.R=1.5;o.end=x.t;return o}
    if(i===j+RB.HOLD-1){const r=(e-x.c)/d;o.out='time';o.R=o.half?.5+.5*r:r;o.end=x.t}}
  return o}
/* 적어 둔 신호를 그 뒤 1시간 봉(진입 봉부터)으로 따라가요. trade()와 같은 규칙 */
function follow(K,o){const d=o.sl-o.e;let stop=o.sl,half=false;
  for(let i=0;i<Math.min(RB.HOLD,K.length);i++){const x=K[i];
    if(x.h>=stop)return{half,out:half?'be':'stop',R:half?.5:-1,end:x.t};
    if(!half){if(x.l<=o.t1){half=true;stop=o.e}}else if(x.l<=o.t2)return{half,out:'tp',R:1.5,end:x.t};
    if(i===RB.HOLD-1&&x.t+HOUR<=Date.now()){const r=(o.e-x.c)/d;return{half,out:'time',R:half?.5+.5*r:r,end:x.t}}}
  return{half,out:null}}
/* ==== 아래는 브라우저에서만: 시세 받기, 알림, 실전 기록 (common.js의 OD를 써요) ==== */
const F='https://fapi.binance.com';
const bars=async(s,iv,q)=>(await OD.binTry(()=>OD.fjson(`${F}/fapi/v1/klines?symbol=${encodeURIComponent(s)}&interval=${iv}&${q}`),3)).map(r=>({t:+r[0],o:+r[1],h:+r[2],l:+r[3],c:+r[4],v:+r[5],end:+r[6]}));
const pool=async(L,k,f)=>{let i=0;await Promise.all(Array.from({length:k},async()=>{while(i<L.length)await f(L[i++])}))};
const closed=(K,now)=>K.filter(b=>b.end<now);
const LS={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
/* 일봉 한 바퀴(하루 한 번): 점수와, 반등 숏을 볼 만큼 오른 적이 있는지 */
async function daily(U,now,say){const day=Math.floor(now/DAY),C=LS.get('od-surge',null);if(C&&C.day===day)return C;
  const btcD=closed(await bars('BTCUSDT','1d','limit=200'),now),btc=new Map(btcD.map(b=>[b.t,b.c])),R={};let dn=0,bad=0;
  await pool(U,6,async u=>{try{const D=closed(await bars(u.s,'1d','limit=200'),now);if(D.length){const age=Math.round((D[D.length-1].t-Math.floor(u.born/DAY)*DAY)/DAY),sc=u.s==='BTCUSDT'?null:score(D,btc,age);
        let hot=0;const L=D.slice(-60);let lo=Infinity;for(let i=0;i<L.length;i++){lo=Math.min(lo,L[i].l);if(i>=L.length-25&&L[i].h>=2.5*lo)hot=1}
        R[u.s]={lo,hot,...(sc?{sc:+sc.score.toFixed(1),w:+sc.w30.toFixed(3),m:sc.moved?1:0}:{})}}}catch(e){bad++}say(`일봉 확인 중… ${++dn}/${U.length}`)});
  if(bad>Math.max(5,U.length*.05))throw OD.binBlock()?new Error('바이낸스가 요청을 잠시 막았어요. 잠시 뒤에 다시 눌러 주세요'):new Error(`${U.length}종목 중 ${bad}종목의 일봉을 받지 못했어요`);
  const o={day,R,bad};if(!bad)LS.set('od-surge',o);return o}
/* 전체 확인. onScore(점수 10 이상)는 일봉이 끝나는 대로 먼저 불러요 */
async function scan0(say=()=>{},onScore){const now=Date.now(),[EX,TK]=await Promise.all([OD.binTry(()=>OD.fjson(F+'/fapi/v1/exchangeInfo')),OD.binTry(()=>OD.fjson(F+'/fapi/v1/ticker/24hr'))]);
  const U=EX.symbols.filter(x=>x.underlyingType==='COIN'&&x.contractType==='PERPETUAL'&&x.status==='TRADING'&&x.quoteAsset==='USDT'&&!OD.isStable(x.symbol)&&!/^(PAXG|XAUT)USDT$/.test(x.symbol)).map(x=>({s:x.symbol,b:OD.symBase(x.symbol),born:+x.onboardDate}));
  const D=await daily(U,now,say),scores=U.filter(u=>D.R[u.s]&&D.R[u.s].sc>=10).map(u=>({...u,...D.R[u.s]})).sort((a,b)=>b.sc-a.sc);onScore&&onScore(scores);
  const high=new Map(TK.map(x=>[x.symbol,+x.highPrice])),pick=U.filter(u=>{const r=D.R[u.s];return r&&now-u.born>=RB.AGE*DAY&&(r.hot||high.get(u.s)>=2.5*r.lo)});
  const out=[];let dn=0,bad=0;
  await pool(pick,4,async u=>{try{const[K,dd]=await Promise.all([bars(u.s,'1h','limit=1500'),bars(u.s,'1d','limit=200')]),t=Date.now();
      out.push({...u,...rebound(K,closed(K,t).length,usual(closed(dd,t)),u.born),p:K[K.length-1].c})}catch(e){bad++}say(`크게 오른 코인의 1시간 봉 확인 중… ${++dn}/${pick.length}`)});
  await record(out);
  return{all:U.length,n:pick.length,bad,coins:out}}
/* 실전 기록 od-rb-log: 신호를 처음 본 때 적고 소리로 알려요. 끝난 신호는 수수료 0.10%와 실제 펀딩비를 뺀 net을 채워요 */
const rid=x=>x.s+'|'+x.t;
async function record(coins){const now=Date.now(),L=LS.get('od-rb-log',[]),have=new Set(L.map(rid)),fresh=[];
  for(const c of coins)for(const o of c.sigs)if(now-o.t<7*DAY&&!have.has(c.s+'|'+o.t)){const r={s:c.s,b:c.b,t:o.t,e:o.e,sl:o.sl,t1:o.t1,t2:o.t2,sp:o.sp,pump:o.pump,seen:now,late:now>o.t+6e5?1:0};L.push(r);have.add(rid(r));if(now<o.t+HOUR&&!o.out)fresh.push(r)}
  const up=new Map();
  for(const r of L.filter(r=>r.net==null)){try{const K=await bars(r.s,'1h',`startTime=${r.t}&limit=${RB.HOLD}`),f=follow(K,r);
      if(!f.out){up.set(rid(r),{half:f.half});continue}
      const FR=await OD.binTry(()=>OD.fjson(`${F}/fapi/v1/fundingRate?symbol=${encodeURIComponent(r.s)}&startTime=${r.t}&endTime=${f.end+HOUR}&limit=1000`)),risk=r.sp/100,fund=FR.reduce((a,x)=>a+ +x.fundingRate,0);
      up.set(rid(r),{half:f.half,out:f.out,R:f.R,end:f.end,net:f.R+(fund-.001)/risk})}catch(e){}}
  /* 받는 동안 다른 탭이 적은 것을 덮지 않게 다시 읽어서 합쳐요 */
  const M=new Map([...LS.get('od-rb-log',[]),...L].map(r=>[rid(r),r]));for(const[k,v]of up)if(M.has(k))M.set(k,{...M.get(k),...v});
  LS.set('od-rb-log',[...M.values()].sort((a,b)=>b.t-a.t).slice(0,500));
  for(const r of fresh){const p=v=>+v.toPrecision(5);OD.notify(`반등 숏 후보: ${r.b}`,`급등 +${(r.pump*100).toFixed(0)}% 뒤 반등이 막혔어요. 손절 ${p(r.sl)} (+${r.sp.toFixed(1)}%). 이번 1시간 안에만 유효해요`,{side:'S',href:'./surge.html',from:'반등 숏',ring:1})}
  dispatchEvent(new CustomEvent('od-rb'))}
let P=null;
const scan=(say,onScore)=>P||(P=(async()=>{const T=Math.floor(Date.now()/HOUR)*HOUR;const go=async()=>{const r=await scan0(say,onScore);LS.set('od-rb-at',{T,t:Date.now()});return r};
  return navigator.locks?navigator.locks.request('od-rb',go):go()})().finally(()=>{P=null}));
/* 반등 숏 화면이 열려 있을 때만 한 시간에 한 번. 다른 화면에서 돌리면 그 화면의 바이낸스 요청이 1분 가까이 밀려요 (PC만: 폰은 데이터가 커서 화면에서 눌렀을 때만). 못 받으면 5분 뒤에 다시 */
let failed=0;
function tick(){const now=Date.now(),T=Math.floor(now/HOUR)*HOUR;if(OD.isPhone()||now-T<30e3||now-failed<3e5||(LS.get('od-rb-at',{}).T||0)>=T||OD.binBlock())return;scan().catch(()=>{failed=Date.now()})}
return{score,rebound,usual,follow,trade,RB,trees,scan,tick}})();
if(typeof module!=='undefined')module.exports=SURGE;
