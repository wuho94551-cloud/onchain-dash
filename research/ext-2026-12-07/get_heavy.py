# 신호 전 48시간의 바이낸스 선물 체결(aggTrades)과 호가 두께(bookDepth) 일별 파일을 받아 시간 단위로 요약
# agg  : /tmp/ext/agg/SYM_DATE.npy   shape (24,5,2,2) = [시간, 주문 크기 구간, 0=시장가 매수/1=시장가 매도, 0=금액(USDT)/1=주문 수]
# depth: /tmp/ext/depth/SYM_DATE.npy shape (24,12)    = [시간, 가격대(-5,-4,-3,-2,-1,-0.2,0.2,1,2,3,4,5 %)] 평균 누적 금액(USDT), 스냅샷 없으면 nan
import requests,zipfile,io,json,sys,time,os,calendar
import numpy as np,pandas as pd,multiprocessing as mp
BASE='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
TH=np.array([1e3,1e4,3e4,1e5]);LV=[-5,-4,-3,-2,-1,-0.2,0.2,1,2,3,4,5]
_S=None
def get(url):
    global _S
    if _S is None: _S=requests.Session()
    for i in range(5):
        try:
            r=_S.get(url,timeout=300)
            if r.status_code==200: return r.content
            if r.status_code==404: return None
        except Exception: _S=requests.Session()
        time.sleep(2+3*i)
    raise RuntimeError('fail '+url)
def day0(d): return calendar.timegm(time.strptime(d,'%Y-%m-%d'))
def do_agg(b,d):
    fn=f'/tmp/ext/agg/{b}_{d}.npy'
    if os.path.exists(fn): return 0
    raw=get(f'{BASE}/data/futures/um/daily/aggTrades/{b}/{b}-aggTrades-{d}.zip')
    if raw is None: return -1
    z=zipfile.ZipFile(io.BytesIO(raw));out=np.zeros((24,5,2,2));h0=day0(d)*1000
    with z.open(z.namelist()[0]) as f:
        first=f.readline();hdr=first[:1].isalpha()
    with z.open(z.namelist()[0]) as f:
        for ch in pd.read_csv(f,header=0 if hdr else None,usecols=[1,2,5,6],names=None if hdr else list(range(7)),chunksize=4_000_000):
            a=ch.to_numpy()
            px=a[:,0].astype(np.float64);q=a[:,1].astype(np.float64);ts=a[:,2].astype(np.int64)
            sd=a[:,3];sd=(sd==True)|(sd=='true')|(sd=='True');sd=sd.astype(np.int8)   # 1 = buyer is maker = 시장가 매도
            nt=px*q
            brk=np.flatnonzero((np.diff(ts)!=0)|(np.diff(sd)!=0))+1;st=np.concatenate(([0],brk))
            on=np.add.reduceat(nt,st);ots=ts[st];osd=sd[st]
            hr=np.clip((ots-h0)//3600000,0,23).astype(np.int64);cl=np.searchsorted(TH,on,'right')
            ix=(hr*5+cl)*2+osd
            out[:,:,:,0]+=np.bincount(ix,weights=on,minlength=240).reshape(24,5,2)
            out[:,:,:,1]+=np.bincount(ix,minlength=240).reshape(24,5,2)
    np.save(fn+'.tmp.npy',out);os.replace(fn+'.tmp.npy',fn);return len(raw)
def do_depth(b,d):
    fn=f'/tmp/ext/depth/{b}_{d}.npy'
    if os.path.exists(fn): return 0
    raw=get(f'{BASE}/data/futures/um/daily/bookDepth/{b}/{b}-bookDepth-{d}.zip')
    if raw is None: return -1
    z=zipfile.ZipFile(io.BytesIO(raw))
    with z.open(z.namelist()[0]) as f: df=pd.read_csv(f)
    ts=df['timestamp'].to_numpy().astype(str);hr=np.array([int(x[11:13]) for x in ts]);pc=df['percentage'].to_numpy();nt=df['notional'].to_numpy()
    out=np.full((24,12),np.nan)
    for j,l in enumerate(LV):
        m=np.abs(pc-l)<1e-6
        s=np.bincount(hr[m],weights=nt[m],minlength=24);c=np.bincount(hr[m],minlength=24)
        out[:,j]=np.where(c>0,s/np.maximum(c,1),np.nan)
    np.save(fn+'.tmp.npy',out);os.replace(fn+'.tmp.npy',fn);return len(raw)
def work(a):
    kind,b,d,z=a
    try: return kind,b,d,(do_agg if kind=='agg' else do_depth)(b,d)
    except Exception as e: return kind,b,d,'ERR '+repr(e)[:200]
if __name__=='__main__':
    plan=json.load(open('/tmp/ext/work/plan.json'))
    which=sys.argv[1]
    key={'agg':'futures/um/daily/aggTrades','depth':'futures/um/daily/bookDepth'}[which]
    tasks=[(which,b,d,z) for b,d,z in plan[key] if not os.path.exists(f'/tmp/ext/{which}/{b}_{d}.npy')]
    tasks.sort(key=lambda x:-x[3]) if which=='agg' else None
    if len(sys.argv)>2: tasks=tasks[:int(sys.argv[2])]
    print('tasks',len(tasks),'GB',round(sum(t[3] for t in tasks)/1e9,2),flush=True)
    t0=time.time();n=0;gb=0;err=0
    with mp.Pool(int(os.environ.get('NP','4'))) as p:
        for kind,b,d,r in p.imap_unordered(work,tasks,chunksize=1):
            n+=1
            if isinstance(r,str): err+=1;print(b,d,r,flush=True)
            elif r>0: gb+=r/1e9
            if n%100==0 or n==len(tasks): print(f'{n}/{len(tasks)} {gb:.2f}GB {time.time()-t0:.0f}s err {err}',flush=True)
    print('DONE',which,n,err,flush=True)
