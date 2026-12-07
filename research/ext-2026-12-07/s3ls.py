import requests,re,sys,json
S=requests.Session()
BASE='https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
def ls_prefixes(prefix):
    out=[];marker=''
    while True:
        r=S.get(BASE,params={'prefix':prefix,'delimiter':'/','marker':marker},timeout=60);r.raise_for_status()
        t=r.text
        out+=re.findall(r'<CommonPrefixes><Prefix>([^<]+)</Prefix>',t)
        if '<IsTruncated>true</IsTruncated>' not in t: break
        m=re.search(r'<NextMarker>([^<]+)</NextMarker>',t)
        marker=m.group(1) if m else out[-1]
    return out
def ls_keys(prefix):
    out=[];marker=''
    while True:
        r=S.get(BASE,params={'prefix':prefix,'marker':marker},timeout=60);r.raise_for_status()
        t=r.text
        ks=re.findall(r'<Key>([^<]+)</Key>.*?<Size>(\d+)</Size>',t)
        out+=[(k,int(s)) for k,s in ks]
        if '<IsTruncated>true</IsTruncated>' not in t: break
        marker=ks[-1][0]
    return out
if __name__=='__main__':
    kind=sys.argv[1]
    p=ls_prefixes(kind)
    syms=[x[len(kind):].strip('/') for x in p]
    json.dump(syms,open(sys.argv[2],'w'))
    print(len(syms),syms[:5])
