#!/usr/bin/env python3
"""거래소 입출금을 하루 한 번 계산해요. GitHub Actions(.github/workflows/flow.yml)가 돌리고, 결과는 data 가지에 올라가요.

쓰는 법: python3 tools/flow.py 결과폴더      (결과폴더에 지난번 결과가 있으면 빠진 날만 이어서 계산해요)

자료 (모두 공개, 키 없음)
- 이더리움 토큰 이동: AWS 공개 보관소 aws-public-blockchain. 하루치 파일이 다음 날 한국 시간 12시 52분쯤 올라와요. 필요한 칸 네 개만 받으면 하루 300MB쯤이에요
- 거래소 지갑: 이 저장소의 cexw.js (W, F, O는 모든 토큰, P는 토큰마다)
- 가격: 바이낸스가 공개하는 하루치 1시간봉 (data.binance.vision). 다음 날 저녁 8시쯤 올라와요
- 코인 목록: tools/flow-coins.json {코인: [바이낸스 선물, 이더리움 토큰 주소, 소수 자리, 유통량]}. 일주일에 한 번 CoinGecko로 새 코인과 유통량을 고쳐요

결과
- flow/코인.json   {b, a 토큰 주소, s 유통량, d 첫날, i [하루에 들어온 양], o [나간 양]} 1년 치. 날짜는 UTC 기준 하루(한국 시간 오전 9시부터 다음 날 9시), 못 센 날은 null
- flow.json       {v, t 계산한 시각, d 마지막 날, n 코인 수, ev 최근 14일의 입금 폭증, c {코인: [평소 하루 입금, 마지막 날 입금, 마지막 날 출금 (유통량의 %), 토큰 주소 앞 8자리]}}. c와 n에는 이더리움에서 거래소로 꾸준히 드나드는 코인만
- flow-log.json   {v, t, d, ev 1년 치 입금 폭증}
- coins.json      {t 고친 때, w 지갑 목록의 지문, c 코인 목록}

입금 폭증(ev): 하루에 거래소로 들어온 양이 그 코인 평소(앞 30일의 가운데 값)의 10배와 유통량의 1%를 넘은 날. 한 번 적은 것은 나중에 유통량이 바뀌어도 고치지 않아요.
{b, s 바이낸스 선물(코인USDT가 아닐 때만), d 날짜, i 들어온 양 %, x 평소의 몇 배, o 나간 양 %, r 그날 가격이 움직인 %, l·h·c 다음 날 05시(UTC)부터 사흘의 저점·고점·끝 %}. 가격 칸은 가격 파일이 올라온 뒤에 채워요
"""
import csv, datetime as dt, hashlib, http.client, io, json, os, re, statistics, sys, time, urllib.error, urllib.request, zipfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

ARC = 'https://aws-public-blockchain.s3.us-east-2.amazonaws.com/'
BNL = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
CG = 'https://api.coingecko.com/api/v3/'
RPC = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://1rpc.io/eth']
KEEP, NEW, X, S, MED, WAIT, HOLD = 365, 60, 10, 1, 30, 5, 72   # 1년 치, 새 코인은 60일 치부터, 10배, 1%, 앞 30일, 5시간 뒤부터 72시간
LEAVE = re.compile('USD|EUR|XAU|PAXG|^BNB$')   # 스테이블코인, 금, 이더리움에 껍데기만 남은 것은 새로 더하지 않아요
COLS = ['token_address', 'from_address', 'to_address', 'value']
HERE = os.path.dirname(os.path.abspath(__file__))
iso, day_of = lambda d: d.isoformat(), dt.date.fromisoformat
def sig(v, n=4): v = float(f'{v:.{n}g}'); return int(v) if v == int(v) else v   # 앞에서 n자리만
r2 = lambda v: round(v, 2)


def get(url, head=None, body=None, tries=5, wait=2):
    """받은 바이트. 없는 파일(404)이면 None"""
    for n in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body, {'user-agent': 'flow', **(head or {})}), timeout=60) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            err = e
        except (OSError, http.client.HTTPException) as e: err = e   # 받다가 끊긴 것도 다시
        if n < tries - 1: time.sleep(wait * (n + 1))
    raise err


def listing(base, prefix, sep=''):
    """S3 목록: 파일 [(이름, 크기)] 또는 sep을 주면 폴더 이름"""
    out, mark = [], ''
    while True:
        x = get(f'{base}?prefix={prefix}&marker={mark}' + (f'&delimiter={sep}' if sep else '')).decode()
        out += re.findall(r'<Prefix>([^<]+/)</Prefix>', x)[1:] if sep else [(k, int(s)) for k, s in re.findall(r'<Key>([^<]*)</Key>.*?<Size>(\d+)</Size>', x)]
        if '<IsTruncated>true' not in x: return out
        mark = (re.findall(r'<NextMarker>([^<]*)', x) or [out[-1][0]])[0]


# ---- 거래소 지갑 (cexw.js) ----
def wallets(js):
    """{주소: 거래소 번호}, {(토큰 앞 8자리 + 주소): 거래소 번호}, 목록의 지문"""
    ex, G, P = {}, {}, {}
    for name in 'OFWP':
        body = re.search(r'const ' + name + r'=\{(.*?)\};', js, re.S)[1]
        for q, w, s in re.findall(r'(?:"([^"]+)"|([\w.]+)):`([^`]*)`', body):
            n = ex.setdefault(q or w, len(ex))
            for a in s.split(): (P if name == 'P' else G)[a] = n
    if len(G) < 300 or len(P) < 200: raise SystemExit('cexw.js에서 지갑 목록을 읽지 못했어요')
    return G, P, hashlib.sha256(json.dumps([sorted(G.items()), sorted(P.items())]).encode()).hexdigest()[:12]


# ---- 하루치 세기 ----
class Ranges(io.RawIOBase):
    """파일에서 미리 받아 둔 구간만 읽는 파일"""
    def __init__(s, size): s.size, s.pos, s.parts = size, 0, []
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.pos
    def seek(s, o, w=0): s.pos = o + (0, s.pos, s.size)[w]; return s.pos
    def read(s, n=-1):
        n = s.size - s.pos if n < 0 else n
        for a, b in s.parts:
            if a <= s.pos and s.pos + n <= a + len(b): s.pos += n; return b[s.pos - n - a:s.pos - a]
        raise OSError('받지 않은 구간')


def count(job):
    """하루(d) 동안 coins {주소: 코인}이 거래소로 들어오고 나간 양 {코인: [들어옴, 나감]} (토큰의 가장 작은 단위)"""
    import numpy as np, pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
    d, coins, G, P = job; pa.set_cpu_count(2); part = lambda k, a, b: get(ARC + k, {'Range': f'bytes={a}-{b}'})
    pad = lambda a: '0x' + '0' * 24 + a   # 보내고 받은 주소는 32바이트로 적혀 있어요
    ga, gn = pa.array([pad(a) for a in G]), np.array([*G.values(), -1]); pa_, pk = pa.array(sorted({pad(a[8:]) for a in P})), pa.array([a[:8] + pad(a[8:]) for a in P]); pn = np.array([*P.values(), -1])
    toks = list(coins); at = {a: n for n, a in enumerate(toks)}; t8 = np.array([a[2:10] for a in toks], dtype=object); sums = np.zeros((len(toks), 2))
    def who(col, tok):   # 거래소 번호, 거래소가 아니면 -1
        e = gn[np.asarray(pc.fill_null(pc.index_in(col, value_set=ga), -1))].copy(); w = np.flatnonzero(np.asarray(pc.is_in(col, value_set=pa_)) & (e < 0))
        if len(w): e[w] = pn[np.asarray(pc.fill_null(pc.index_in(pc.binary_join_element_wise(pa.array(t8[tok[w]]), col.take(pa.array(w)), ''), value_set=pk), -1))]
        return e
    files = listing(ARC, f'v1.0/eth/token_transfers/date={d}/')
    if not files: return d, None
    for k, size in files:
        z = min(size, 1 << 17); f = Ranges(size); f.parts = [(size - z, part(k, size - z, size - 1))]; m = pq.read_metadata(f); need = []
        for g in range(m.num_row_groups):
            for c in range(m.num_columns):
                q = m.row_group(g).column(c)
                if q.path_in_schema in COLS: a = q.dictionary_page_offset or q.data_page_offset; need.append((a, a + q.total_compressed_size))
        cut = [(a, x, min(b, x + (16 << 20))) for a, b in need for x in range(a, b, 16 << 20)]
        with ThreadPoolExecutor(8) as ex: got = list(ex.map(lambda c: part(k, c[1], c[2] - 1), cut))
        for a, _ in need: f.parts.append((a, b''.join(g for c, g in zip(cut, got) if c[0] == a)))
        del got; t = pq.ParquetFile(f, read_dictionary=COLS[:1], pre_buffer=False)
        for g in range(m.num_row_groups):
            for b in t.read_row_group(g, columns=COLS).to_batches():
                tok = np.array([at.get(x, -1) for x in b.column(0).dictionary.to_pylist()] or [-1])[np.asarray(b.column(0).indices)]; v = np.asarray(b.column(3)); w = np.flatnonzero((tok >= 0) & (v > 0))
                if not len(w): continue
                q = pa.array(w); tok = tok[w]; v = v[w]; x, y = who(b.column(1).take(q), tok), who(b.column(2).take(q), tok)
                for j, on in ((0, (x < 0) & (y >= 0)), (1, (x >= 0) & (y < 0))): np.add.at(sums[:, j], tok[on], v[on])
    return d, {coins[a]: [float(x) for x in sums[n]] for a, n in at.items()}


# ---- 입금 폭증 ----
def usual(I, O, s, k):
    """k번째 날 전 30일의 평소 하루 입금(가운데 값). 이더리움에서 거래소로 드나드는 일이 드문 코인은 None: 평소 값이 0에 가까워서 조금만 들어와도 몇백 배가 돼요.
    이동 있는 날이 60%, 드나든 양의 가운데 값이 유통량의 0.01%는 돼야 해요"""
    w = [(a, b) for a, b in zip(I[max(0, k - MED):k], O[max(0, k - MED):k]) if a is not None]; both = [a + b for a, b in w]
    if len(w) >= 12 and statistics.median(both) >= s * 1e-4 and sum(b > 0 for b in both) >= len(w) * .6: return statistics.median(a for a, _ in w)


def surges(I, O, s, days):
    """들어온 양 I, 나간 양 O(하루씩, 못 센 날은 None), 유통량 s, 볼 날 번호 days → [(날 번호, 들어온 %, 몇 배, 나간 %)]. 그날 전까지의 값만 써요"""
    out = []
    for k in days:
        m = usual(I, O, s, k)
        if m and I[k] is not None and I[k] >= X * m and I[k] >= s * S / 100: out.append((k, I[k] / s * 100, I[k] / m, O[k] / s * 100))
    return out


# ---- 가격 (바이낸스 선물 1시간봉) ----
class Prices:
    def __init__(s): s.mem = {}
    def day(s, sym, d):
        """{시간: [고가, 저가, 종가]}. 파일이 아직 없으면 None"""
        if (sym, d) not in s.mem:
            z = get(f'{BNL}/data/futures/um/daily/klines/{sym}/1h/{sym}-1h-{d}.zip'); H = None
            if z:
                z = zipfile.ZipFile(io.BytesIO(z)); H = {}
                for r in csv.reader(io.TextIOWrapper(z.open(z.namelist()[0]))):
                    if r and r[0].isdigit(): H[int(r[0]) // 3600000] = [float(r[2]), float(r[3]), float(r[4])]
            s.mem[sym, d] = H
        return s.mem[sym, d]


def fill(e, sym, px, last, old):
    """입금 폭증 하나의 가격 칸. 필요한 파일이 다 있을 때만 채워요 (last = 가격 파일이 있을 만한 마지막 날, old = 이보다 오래된 것은 더 찾지 않아요)"""
    if e['d'] < old: return
    d = day_of(e['d']); t0 = (d - dt.date(1970, 1, 1)).days * 24 + 24; H = {}
    if 'r' not in e and d <= last:
        for k in (-1, 0): H.update(px.day(sym, iso(d + dt.timedelta(k))) or {})
        if t0 - 1 in H and t0 - 25 in H: e['r'] = r2((H[t0 - 1][2] / H[t0 - 25][2] - 1) * 100)
    if 'c' not in e and d + dt.timedelta(4) <= last:
        for k in range(1, 5): H.update(px.day(sym, iso(d + dt.timedelta(k))) or {})
        a = t0 + WAIT; L = [H[t] for t in range(a, a + HOLD) if t in H]
        if a - 1 in H and len(L) == HOLD: p = H[a - 1][2]; e.update(l=r2((min(x[1] for x in L) / p - 1) * 100), h=r2((max(x[0] for x in L) / p - 1) * 100), c=r2((L[-1][2] / p - 1) * 100))


# ---- 코인 목록 고치기 ----
def refresh(C, px, last):
    """새로 생긴 바이낸스 선물 중 이더리움 토큰을 더하고 유통량을 고쳐요. 심볼만 같은 다른 코인을 고르지 않게 가격까지 맞춰 봐요. 못 받으면 쓰던 목록 그대로"""
    cg = lambda q: json.loads(get(CG + q, tries=4, wait=30)); top = []
    for p in range(1, 7): top += cg(f'coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page={p}'); time.sleep(15)
    adr = {x['id']: str((x.get('platforms') or {}).get('ethereum') or '').lower() for x in cg('coins/list?include_platform=true')}
    by, sup = {}, {}
    for x in top:
        a = adr.get(x['id'], '')
        if re.fullmatch(r'0x[0-9a-f]{40}', a): by.setdefault(str(x['symbol']).upper(), []).append((x['current_price'] or 0, a, x['circulating_supply'] or 0)); sup[a] = x['circulating_supply'] or 0
    N = {b: [y, a, n, sig(sup[a], 6) if sup.get(a) else s] for b, (y, a, n, s) in C.items()}; seen = {y for y, *_ in C.values()}; live = iso(last)
    for p in listing(BNL, 'data/futures/um/daily/klines/', '/'):
        y = p.split('/')[-2]; m = re.fullmatch(r'(1000000|10000|1000|1M)?([A-Z0-9]+?)USDT', y)
        if not m or y in seen or m[2] in N or m[2] not in by or LEAVE.search(m[2]): continue
        k = {None: 1, '1M': 1e6}.get(m[1]) or float(m[1]); H = px.day(y, live)
        if not H: continue   # 거래가 끝난 선물
        c = H[max(H)][2] / k; z = [q for q in by[m[2]] if q[0] and .7 < q[0] / c < 1.4 and q[2]]
        if not z: continue
        a, s = min(z, key=lambda q: abs(q[0] / c - 1))[1:]
        for u in RPC:
            try: n = int(json.loads(get(u, {'content-type': 'application/json'}, json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'eth_call', 'params': [{'to': a, 'data': '0x313ce567'}, 'latest']}).encode(), tries=2))['result'], 16); break
            except (OSError, KeyError, TypeError, ValueError): n = None
        if n is not None and n <= 36: N[m[2]] = [y, a, n, sig(s, 6)]; print('새 코인', m[2], y, a, flush=True)
    return N


def main(out):
    t0 = time.time(); os.makedirs(out + '/flow', exist_ok=True); js = open(HERE + '/../cexw.js', encoding='utf-8').read(); G, P, mark = wallets(js); px = Prices()
    read = lambda f, d=None: json.load(open(f'{out}/{f}', encoding='utf-8')) if os.path.exists(f'{out}/{f}') else d
    def write(f, o): open(f'{out}/{f}', 'w', encoding='utf-8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':')))
    now = dt.datetime.now(dt.UTC); have = [k for k in range(1, 4) if listing(ARC, f'v1.0/eth/token_transfers/date={iso(now.date() - dt.timedelta(k))}/')]
    if not have: raise SystemExit('최근 사흘치 이동 기록이 아직 없어요')
    end = now.date() - dt.timedelta(have[0]); start = end - dt.timedelta(KEEP - 1); last = now.date() - dt.timedelta(1 if now.hour >= 12 else 2)
    meta = read('coins.json') or {'t': 0, 'w': mark, 'c': json.load(open(HERE + '/flow-coins.json', encoding='utf-8'))}; C, tm = meta['c'], meta['t']; fresh = meta['w'] != mark or not (read('flow.json') and read('flow-log.json'))
    if time.time() - tm > 7 * 86400 - 3600:
        try: C, tm = refresh(C, px, last), int(time.time())
        except Exception as e: print('코인 목록은 그대로 써요:', repr(e)[:200], flush=True)
    # 코인마다 빠진 날 찾기. 지갑 목록이 바뀌면 처음부터 다시 세요 (옛 목록으로 센 평소 값과 견주면 안 돼요)
    H, need, todo = {}, {}, {}; D = [iso(start + dt.timedelta(n)) for n in range(KEEP)]; pos = {d: n for n, d in enumerate(D)}
    for b, (y, a, n, s) in C.items():
        o = None if fresh else read(f'flow/{b}.json'); I, O = [None] * KEEP, [None] * KEEP; miss = range(0 if fresh else KEEP - NEW, KEEP)
        if o and o['a'] == a:
            k0 = (day_of(o['d']) - start).days
            for k, (i, q) in enumerate(zip(o['i'], o['o'])):
                if 0 <= k + k0 < KEEP: I[k + k0], O[k + k0] = i, q
            miss = [k for k in range(max(0, k0 + len(o['i']) - 10), KEEP) if I[k] is None]
        H[b], todo[b] = [I, O], miss
        for k in miss: need.setdefault(D[k], {})[a] = b
    print(f'{len(C)}개 코인, {D[0]}~{D[-1]}, 셀 날 {len(need)}일', flush=True)
    with ProcessPoolExecutor(min(3, os.cpu_count() or 1)) as ex:
        for n, (d, R) in enumerate(ex.map(count, [(d, need[d], G, P) for d in sorted(need, reverse=True)])):
            for b, v in (R or {}).items():
                for j in (0, 1): H[b][j][pos[d]] = sig(v[j] / 10 ** C[b][2])
            if n % 30 == 0: print(d, f'{time.time() - t0:.0f}초', flush=True)
    ev, now_c = [] if fresh else [e for e in read('flow-log.json')['ev'] if e['d'] >= D[0]], {}; had = {(e['b'], e['d']) for e in ev}
    for b, (I, O) in H.items():
        y, _, _, s = C[b]; sym = {} if y == b + 'USDT' else {'s': y}; m = usual(I, O, s, KEEP - 1)
        ev += [{'b': b, **sym, 'd': D[k], 'i': sig(i, 3), 'x': sig(x, 3), 'o': sig(o, 3)} for k, i, x, o in surges(I, O, s, todo[b]) if (b, D[k]) not in had]
        if I[-1] is not None and m is not None: now_c[b] = [*(sig(v / s * 100, 3) for v in (m, I[-1], O[-1])), C[b][1][2:10]]
        k0 = next((k for k, a in enumerate(I) if a is not None), KEEP)
        if k0 < KEEP: write(f'flow/{b}.json', {'b': b, 'a': C[b][1], 's': s, 'd': D[k0], 'i': I[k0:], 'o': O[k0:]})
    old = '' if fresh else iso(end - dt.timedelta(NEW + 15))
    with ThreadPoolExecutor(16) as ex: list(ex.map(lambda e: fill(e, C[e['b']][0], px, last, old), ev))
    ev.sort(key=lambda e: (e['d'], e['i']), reverse=True); head = {'v': 1, 't': int(time.time() * 1000), 'd': D[-1]}
    write('flow-log.json', {**head, 'ev': ev}); write('flow.json', {**head, 'n': len(now_c), 'ev': [e for e in ev if e['d'] > iso(end - dt.timedelta(14))], 'c': now_c}); write('coins.json', {'t': tm, 'w': mark, 'c': C})
    print(f'끝: {len(now_c)}개 코인, 입금 폭증 {len(ev)}건 (마지막 날 {sum(e["d"] == D[-1] for e in ev)}건), {time.time() - t0:.0f}초')


if __name__ == '__main__': main(sys.argv[1] if len(sys.argv) > 1 else 'out')
