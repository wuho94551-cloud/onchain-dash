# 바이낸스 현물·선물 상장 구간 (일봉 파일 목록의 첫 날짜와 마지막 날짜)
# 현물은 이름이 다른 경우가 있어(예: 1000SATS, 1MBABYDOGE, BEAMX, RAY) 후보 이름을 모두 찾아본 뒤,
# 같은 날 선물 종가와 값이 맞는(±10%) 것만 같은 코인으로 인정한다.
import json,re,sys,time,io,zipfile,requests,concurrent.futures as cf
BASE='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
sys.path.insert(0,'/tmp/ext/work');import symmap
SYMS=symmap.SYMS
fut=set(json.load(open('/tmp/ext/work/metrics_syms.json')));spot=set(json.load(open('/tmp/ext/work/spotagg_syms.json')))
SPOT_ALIAS={'RAYDIUMUSDT':['RAYUSDT'],'1000BTTUSDT':['BTTCUSDT']}
W0='2025-11-23'   # 시험 기간 시작
# 선물이 없는 코인은 Bybit 신호가(연구 화면 계산의 e.p)와 같은 날 현물 종가를 대조: (날짜, Bybit 값, Bybit 배수)
BYBIT_PX={'1000BTTUSDT':('2026-01-05',0.000464,1000)}
def get(params,stream=False):
    for i in range(6):
        try:
            r=requests.get(BASE,params=params,timeout=60)
            if r.status_code==200: return r.text
        except Exception: pass
        time.sleep(1.5*(i+1))
    raise RuntimeError('list fail '+str(params))
def dates(kind,b):
    prefix=f'data/{kind}/{b}/1d/{b}-1d-';out=[];marker=''
    while True:
        t=get({'prefix':prefix,'marker':marker})
        ks=re.findall(r'<Key>([^<]+)</Key>',t)
        out+=[k[-14:-4] for k in ks if k.endswith('.zip')]
        if '<IsTruncated>true</IsTruncated>' not in t or not ks: break
        marker=ks[-1]
    return sorted(out)
def close(kind,b,d):
    url=f'{BASE}/data/{kind}/{b}/1d/{b}-1d-{d}.zip'
    for i in range(6):
        try:
            r=requests.get(url,timeout=60)
            if r.status_code==200:
                z=zipfile.ZipFile(io.BytesIO(r.content));rows=[l.split(',') for l in z.read(z.namelist()[0]).decode().strip().split('\n')]
                rows=[x for x in rows if x[0].isdigit()];return float(rows[-1][4])
            if r.status_code==404: return None
        except Exception: pass
        time.sleep(1.5*(i+1))
    raise RuntimeError('get fail '+url)
def mult(b):
    m=re.match(r'^(1000000|10000|1000|1M)(?=[A-Z])',b);return {'1M':1000000}.get(m.group(1),None) or int(m.group(1)) if m else 1
def one(s):
    fb=symmap.bin_sym(s);fb=fb if fb in fut else None;base=symmap.sym_base(s)
    cands=[base+'USDT'];
    if fb: cands+=[fb,re.sub(r'^(1000000|10000|1000|1M)(?=[A-Z])','',fb)]
    cands+=SPOT_ALIAS.get(s,[]);cands=[c for i,c in enumerate(cands) if c in spot and c not in cands[:i]]
    o={'bf':None,'bfe':None,'bs':None,'be':None,'sp':None,'chk':None,'cands':cands}
    fd=dates('futures/um/daily/klines',fb) if fb else []
    if fd: o['bf'],o['bfe']=fd[0],fd[-1]
    best=None
    for c in cands:
        sd=dates('spot/daily/klines',c)
        if not sd: continue
        rec={'sp':c,'bs':sd[0],'be':sd[-1],'chk':None}
        common=sorted(set(sd)&set(fd));inw=[d for d in common if d>=W0]
        if common:
            # 상장폐지 날의 튀는 값을 피해서, 시험 기간 안 공통 날짜의 끝에서 15번째(부족하면 가운데) 날로 대조
            pool=inw if inw else common;d=pool[-15] if len(pool)>=30 else pool[len(pool)//2]
            a=close('spot/daily/klines',c,d);b=close('futures/um/daily/klines',fb,d)
            if a and b:
                ratio=a*mult(fb)/mult(c)/b;rec['chk']=[d,round(ratio,4)]
                if abs(ratio-1)<=.1: rec['ok']=True
        elif s in BYBIT_PX and BYBIT_PX[s][0] in sd:
            d,px,k=BYBIT_PX[s];a=close('spot/daily/klines',c,d)
            if a:
                ratio=a*k/mult(c)/px;rec['chk']=[d,round(ratio,4),'bybit']
                if abs(ratio-1)<=.3: rec['ok']=True     # 신호 시각 값과 그날 종가라 넉넉히
        elif not fd: rec['ok']=None
        if best is None or (rec.get('ok') and not best.get('ok')): best=rec
    if best: o.update(best)
    return s,o
L={}
with cf.ThreadPoolExecutor(12) as ex:
    for s,o in ex.map(one,SYMS): L[s]=o
json.dump(L,open('/tmp/ext/out/x-listing-full.json','w'),separators=(',',':'))
# 연구 화면이 읽는 파일: bf 선물 첫 거래일, bs·be 현물 첫·마지막 거래일(같은 코인으로 확인된 것만), sp 현물 종목명
X={s:{'bf':v['bf'],'bs':v['bs'] if v.get('ok') else None,'be':v['be'] if v.get('ok') else None,'sp':v['sp'] if v.get('ok') else None} for s,v in L.items()}
json.dump(X,open('/tmp/ext/out/x-listing.json','w'),separators=(',',':'))
ok=[s for s,v in L.items() if v.get('ok')];bad=[(s,v['sp'],v['bs'],v['be'],v['chk']) for s,v in L.items() if v['sp'] and v.get('ok') is not True]
print('symbols',len(L),'| futures',sum(1 for v in L.values() if v['bf']),'| spot verified',len(ok),'| spot candidate not verified',len(bad))
for x in bad: print('  ',x)
print('renamed spot:',[(s,v['sp']) for s,v in L.items() if v.get('ok') and v['sp']!=symmap.sym_base(s)+'USDT'])
print('spot ended before 2026-12-01:',[(s,v['sp'],v['be']) for s,v in L.items() if v.get('ok') and v['be']<'2026-12-01'])
rs=[abs(v['chk'][1]-1) for v in L.values() if v.get('ok')];print('max price gap among verified',round(max(rs),4),'| over 2%:',[(s,v['chk']) for s,v in L.items() if v.get('ok') and abs(v['chk'][1]-1)>.02])
