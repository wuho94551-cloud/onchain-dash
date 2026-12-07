# 바이낸스 선물 metrics(5분 간격: 미결제약정, 상위 트레이더·전체 계정 롱숏 비율, 테이커 비율) 일별 파일을 받아 종목별 npz 로 저장
import requests,zipfile,io,json,sys,time,os,threading,re,calendar
import numpy as np, concurrent.futures as cf
BASE='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
M=json.load(open('/tmp/ext/work/map.json'));BSYMS=sorted(set(M.values()))
OUT='/tmp/ext/metrics';FROM='2025-10-31'
tl=threading.local()
def sess():
    if not hasattr(tl,'s'): tl.s=requests.Session()
    return tl.s
def get(url,params=None,tries=5):
    for i in range(tries):
        try:
            r=sess().get(url,params=params,timeout=60)
            if r.status_code==200: return r
            if r.status_code==404: return None
        except Exception: pass
        time.sleep(1+2*i)
    raise RuntimeError('fail '+url)
def list_days(bs):
    prefix=f'data/futures/um/daily/metrics/{bs}/{bs}-metrics-';marker=prefix+FROM+'.zip.CHECKSUM';out=[]
    while True:
        t=get(BASE,{'prefix':prefix,'marker':marker}).text
        ks=re.findall(r'<Key>([^<]+)</Key>',t);out+=[k for k in ks if k.endswith('.zip')]
        if '<IsTruncated>true</IsTruncated>' not in t or not ks: break
        marker=ks[-1]
    return out
DC={}
def dsec(d):
    v=DC.get(d)
    if v is None: v=DC[d]=calendar.timegm(time.strptime(d,'%Y-%m-%d'))
    return v
def fl(x):
    try: return float(x)
    except Exception: return float('nan')
def fetch(key):
    r=get(BASE+'/'+key)
    if r is None: return None
    z=zipfile.ZipFile(io.BytesIO(r.content));txt=z.read(z.namelist()[0]).decode();rows=[]
    for ln in txt.split('\n'):
        if not ln or ln[0]=='c': continue
        p=ln.split(',');ts=p[0]
        t=dsec(ts[:10])+int(ts[11:13])*3600+int(ts[14:16])*60+int(ts[17:19])
        rows.append((t,fl(p[2]),fl(p[3]),fl(p[4]),fl(p[5]),fl(p[6]),fl(p[7])))
    return np.array(rows,dtype=np.float64) if rows else None
POOL=cf.ThreadPoolExecutor(64);LOCK=threading.Lock();STAT={'files':0,'syms':0,'miss':0,'t0':time.time()}
def do_sym(bs):
    fn=f'{OUT}/{bs}.npz'
    if os.path.exists(fn): 
        with LOCK: STAT['syms']+=1
        return
    keys=list_days(bs);arrs=[a for a in POOL.map(fetch,keys) if a is not None]
    if arrs:
        A=np.concatenate(arrs);A=A[np.argsort(A[:,0],kind='stable')]
        _,ix=np.unique(A[:,0],return_index=True);A=A[ix]
        np.savez_compressed(fn+'.tmp.npz',t=A[:,0].astype(np.int64),oi=A[:,1],oiv=A[:,2],ta=A[:,3].astype(np.float32),tp=A[:,4].astype(np.float32),ga=A[:,5].astype(np.float32),tk=A[:,6].astype(np.float32),nfiles=len(arrs),first=keys[0][-14:-4],last=keys[-1][-14:-4])
        os.replace(fn+'.tmp.npz',fn)
    with LOCK:
        STAT['files']+=len(keys);STAT['syms']+=1;STAT['miss']+=len(keys)-len(arrs)
        print(f"{STAT['syms']}/{len(BSYMS)} {bs} files {len(keys)} rows {sum(len(a) for a in arrs)} total_files {STAT['files']} {time.time()-STAT['t0']:.0f}s",flush=True)
with cf.ThreadPoolExecutor(4) as ex:
    for f in [ex.submit(do_sym,bs) for bs in BSYMS]:
        try: f.result()
        except Exception as e: print('ERR',e,flush=True)
print('DONE',STAT,flush=True)
