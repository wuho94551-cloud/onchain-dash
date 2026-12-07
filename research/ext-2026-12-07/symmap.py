# Bybit 종목명 -> 바이낸스 선물 종목명. 사이트의 binSym 규칙 + 이름이 다른 코인 몇 개(가격 대조로 따로 확인)
import json,re
EV=json.load(open('/tmp/ext/keys/events.json'))
REST='ADA,APT,ATOM,AVAX,AVNT,AXIS,AXL,AXS,BCH,BEL,CRO,FARTCOIN,FET,IDOL,JST,LINK,LUNA2,OROCHI,PONS,SOL,XAUT'.split(',')
SYMS=sorted(set(s for s,_ in EV['ev'])|set(s for s,_ in EV['ev20'])|set(x+'USDT' for x in REST))
ALIAS={'PUMPFUNUSDT':'PUMPUSDT','1000000BABYDOGEUSDT':'1MBABYDOGEUSDT','10000SATSUSDT':'1000SATSUSDT','1000NEIROCTOUSDT':'NEIROUSDT','1000TAGUSDT':'TAGUSDT','1000TOSHIUSDT':'TOSHIUSDT','1000TURBOUSDT':'TURBOUSDT','RAYDIUMUSDT':'RAYSOLUSDT','SKYAI1USDT':'SKYAIUSDT','SOLAYERUSDT':'LAYERUSDT','BEAMUSDT':'BEAMXUSDT','BROCCOLIUSDT':'BROCCOLI714USDT'}
def sym_scale(s):
    m=re.match(r'^(1000000|10000|1000)(?=[A-Z])',s) or re.search(r'(1000000|10000|1000)USDT$',s)
    return int(m.group(1)) if m else 1
def sym_base(s):
    b=re.sub(r'USDT$','',s);b=re.sub(r'^(1000000|10000|1000)','',b);return re.sub(r'(1000000|10000|1000)$','',b)
def bin_sym(s):
    if s in ALIAS: return ALIAS[s]
    k=sym_scale(s)
    return f'{k}{sym_base(s)}USDT' if k>1 else s
def mapping(avail):
    return {s:bin_sym(s) for s in SYMS if bin_sym(s) in avail}
if __name__=='__main__':
    av=set(json.load(open('/tmp/ext/work/metrics_syms.json')))
    m=mapping(av);print(len(SYMS),'bybit syms;',len(m),'mapped;',sum(1 for a,b in m.items() if a!=b),'renamed')
    print({a:b for a,b in m.items() if a!=b})
    print('unmapped:',[s for s in SYMS if s not in m])
    n=sum(1 for s,_ in EV['ev'] if s in m);print('EV covered',n,'of',len(EV['ev']),' EV20',sum(1 for s,_ in EV['ev20'] if s in m),'of',len(EV['ev20']))
    json.dump(m,open('/tmp/ext/work/map.json','w'))
