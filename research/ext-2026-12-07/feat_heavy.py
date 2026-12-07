# 시간 요약(npy) -> 신호별 값. 창: 신호 직전 1시간(w1), 6시간(w6), 24시간(w24), 그 전날 같은 시각까지(ref: 24시간 전보다 앞, 전날 0시부터)
import json,os,sys,datetime,numpy as np
M=json.load(open('/tmp/ext/work/map.json'));EV=json.load(open('/tmp/ext/keys/events.json'))
B=int(datetime.datetime(2025,11,23,tzinfo=datetime.timezone.utc).timestamp())
def day(t): return datetime.datetime.fromtimestamp(t,datetime.timezone.utc).strftime('%Y-%m-%d')
CACHE={}
def load(kind,b,d):
    k=(kind,b,d)
    if k not in CACHE:
        fn=f'/tmp/ext/{kind}/{b}_{d}.npy';CACHE[k]=np.load(fn) if os.path.exists(fn) else None
    return CACHE[k]
def hours(kind,b,t0,shape):
    # 신호 전 48시간의 시간별 배열 (0 = 직전 1시간), 없는 시간은 nan
    out=np.full((48,)+shape,np.nan)
    for k in range(48):
        ts=t0-3600*(k+1);a=load(kind,b,day(ts))
        if a is not None: out[k]=a[(ts%86400)//3600]
    return out
def I(x): return None if not np.isfinite(x) else int(round(float(x)))
which=sys.argv[1];res={'base':B,'ev':{},'ev20':{}};n=0;full=0
for name in ('ev','ev20'):
    for s,t in EV[name]:
        if s not in M: continue
        b=M[s];hod=(t%86400)//3600 or 24      # 전날 파일에서 쓸 수 있는 ref 시간 수
        if which=='depth':
            Hh=hours('depth',b,t,(12,))
            if not np.isfinite(Hh[0]).any() and not np.isfinite(Hh[:6]).any(): continue
            def win(a):
                with np.errstate(all='ignore'): m=np.nanmean(a,axis=0)
                return [I(m[4]),I(m[7]),I(m[3]),I(m[8]),I(m[0]),I(m[11])]   # 매수1% 매도1% 매수2% 매도2% 매수5% 매도5%
            ref=Hh[24:24+hod] if hod>=6 else Hh[0:0]
            row=[(t-B)//3600]+win(Hh[:1])+win(Hh[:6])+(win(ref) if len(ref) else [None]*6)
        else:
            Hh=hours('agg',b,t,(5,2,2))
            if not np.isfinite(Hh[:24]).all(): continue
            def win(a): return [I(x) for x in a[:,:,:,0].sum(0).reshape(-1)]       # 구간5 x (매수,매도) 금액
            def cnt(a): return [I(a[:,:,:,1].sum())]
            ref=Hh[24:24+hod] if (hod>=6 and np.isfinite(Hh[24:24+hod]).all()) else None
            row=[(t-B)//3600]+win(Hh[:1])+win(Hh[:6])+win(Hh[:24])+cnt(Hh[:24])+((win(ref)+cnt(ref)+[int(hod)]) if ref is not None else [None]*12)
            full+=ref is not None
        res[name].setdefault(s,[]).append(row);n+=1
print(which,'event rows',n,'with ref',full)
json.dump(res,open(f'/tmp/ext/out/x-{which}-ev.json','w'),separators=(',',':'));print(os.path.getsize(f'/tmp/ext/out/x-{which}-ev.json'))
