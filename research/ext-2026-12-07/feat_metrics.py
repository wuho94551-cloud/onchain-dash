# metrics npz -> 신호 시점 값(지연 0,1,4,24,72,168시간)과 일별 00:00 UTC 값
import json,os,sys,datetime,numpy as np
M=json.load(open('/tmp/ext/work/map.json'));EV=json.load(open('/tmp/ext/keys/events.json'))
B=int(datetime.datetime(2025,11,23,tzinfo=datetime.timezone.utc).timestamp())
H0=int(datetime.datetime(2025,11,1,tzinfo=datetime.timezone.utc).timestamp());NH=402*24
LAGS=[0,1,4,24,72,168]
def hourly(b):
    z=np.load(f'/tmp/ext/metrics/{b}.npz');t=z['t']
    hs=H0+3600*np.arange(NH)
    ix=np.searchsorted(t,hs-300,'right')-1          # 마지막으로 찍힌 값: 시각 <= 정시 - 5분
    ok=(ix>=0)&(t[np.maximum(ix,0)]>=hs-3600)
    out={}
    for k in ('oi','oiv','ta','tp','ga'):
        v=z[k].astype(np.float64)[np.maximum(ix,0)];v[~ok]=np.nan;out[k]=v
    return out
def share(r): return r/(1+r)
def q(x,s=1e4):
    return None if (x is None or not np.isfinite(x)) else int(round(float(x)*s))
res={'base':B,'lags':LAGS,'cols':['h','p','ta*6','tp*6','ga*6','oi*6'],'ev':{},'ev20':{},'bsym':{}}
pan={'from':'2025-11-01','days':402,'pan':{}}
HS={}
for s,b in sorted(M.items()):
    if not os.path.exists(f'/tmp/ext/metrics/{b}.npz'): continue
    h=hourly(b);HS[s]=h;res['bsym'][s]=b
    d=np.arange(402)*24
    pan['pan'][s]={'ta':[q(x) for x in share(h['ta'][d])],'tp':[q(x) for x in share(h['tp'][d])],'ga':[q(x) for x in share(h['ga'][d])],'oi':[q(x) for x in np.log(np.where(h['oi'][d]>0,h['oi'][d],np.nan))]}
n=0;miss=0
for name in ('ev','ev20'):
    for s,t in EV[name]:
        if s not in HS: continue
        h=HS[s];i=(t-H0)//3600
        row=[(t-B)//3600]
        p=h['oiv'][i]/h['oi'][i] if h['oi'][i]>0 else np.nan
        row.append(None if not np.isfinite(p) else float(f'{p:.6g}'))
        for k in ('ta','tp','ga'):
            row+=[q(share(h[k][i-L])) if i-L>=0 else None for L in LAGS]
        row+=[q(np.log(h['oi'][i-L])) if (i-L>=0 and h['oi'][i-L]>0) else None for L in LAGS]
        if row[2] is None: miss+=1
        res[name].setdefault(s,[]).append(row);n+=1
print('events with rows',n,'missing value at signal',miss,'symbols',len(HS))
os.makedirs('/tmp/ext/out',exist_ok=True)
json.dump(res,open('/tmp/ext/out/x-pos-ev.json','w'),separators=(',',':'))
json.dump(pan,open('/tmp/ext/out/x-pos-pan.json','w'),separators=(',',':'))
print({f:os.path.getsize('/tmp/ext/out/'+f) for f in os.listdir('/tmp/ext/out')})
# 원본 대조용: ARK 2026-09-30 16:00 신호
s='ARKUSDT';t=int(datetime.datetime(2026,9,30,16,tzinfo=datetime.timezone.utc).timestamp());h=HS[s];i=(t-H0)//3600
print('ARK 09-30 16:00 ->',{k:float(h[k][i]) for k in h})
