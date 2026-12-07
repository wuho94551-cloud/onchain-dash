# 신호마다 필요한 (종목, 날짜) 파일 목록과 크기
import json,re,sys,datetime,time
sys.path.insert(0,'/tmp/ext/work')
import requests,concurrent.futures as cf
BASE='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
M=json.load(open('/tmp/ext/work/map.json'));EV=json.load(open('/tmp/ext/keys/events.json'))
def day(t): return datetime.datetime.fromtimestamp(t,datetime.timezone.utc).strftime('%Y-%m-%d')
need={}
for name in ('ev','ev20'):
    for s,t in EV[name]:
        if s not in M: continue
        b=M[s]
        for d in (day(t-1),day(t-1-86400)): need.setdefault(b,set()).add(d)
print('symbols',len(need),'coin-days',sum(len(v) for v in need.values()))
def ls(args):
    kind,b=args;S=requests.Session();name=kind.split('/')[-1]
    prefix=f'data/{kind}/{b}/{b}-{name}-';marker=prefix+'2025-11-20';out={}
    while True:
        for i in range(5):
            try:
                t=S.get(BASE,params={'prefix':prefix,'marker':marker},timeout=60).text;break
            except Exception: time.sleep(2)
        ks=re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>',t)
        for k,z in ks:
            if k.endswith('.zip'): out[k[-14:-4]]=int(z)
        if '<IsTruncated>true</IsTruncated>' not in t or not ks: break
        marker=ks[-1][0]
    return kind,b,out
res={}
with cf.ThreadPoolExecutor(24) as ex:
    for kind,b,out in ex.map(ls,[(k,b) for k in ('futures/um/daily/aggTrades','futures/um/daily/bookDepth') for b in need]):
        res.setdefault(kind,{})[b]=out
plan={}
for kind,r in res.items():
    L=[];miss=0
    for b,ds in need.items():
        for d in sorted(ds):
            z=r.get(b,{}).get(d)
            if z is None: miss+=1
            else: L.append((b,d,z))
    plan[kind]=L
    tot=sum(z for _,_,z in L)
    print(kind,'files',len(L),'missing',miss,'GB',round(tot/1e9,2),'max MB',round(max(z for _,_,z in L)/1e6,1),'median MB',round(sorted(z for _,_,z in L)[len(L)//2]/1e6,2))
json.dump(plan,open('/tmp/ext/work/plan.json','w'))
