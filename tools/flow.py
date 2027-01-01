#!/usr/bin/env python3
"""거래소 입출금을 하루 한 번 계산해요. GitHub Actions(.github/workflows/flow.yml)가 돌리고, 결과는 data 가지에 올라가요.

쓰는 법: python3 tools/flow.py 결과폴더      (결과폴더에 지난번 결과가 있으면 빠진 날만 이어서 계산해요)
        python3 tools/flow.py 결과폴더 look (새로 셀 것이 있으면 그 까닭을 한 줄 찍고, 없으면 아무것도 찍지 않아요. 몇 초)

자료 (모두 공개, 키 없음)
- 이더리움 토큰 이동: AWS 공개 보관소 aws-public-blockchain. 하루치 파일이 다음 날 한국 시간 12시 52분쯤 올라와요. 필요한 칸 네 개만 받으면 하루 300MB쯤이에요
- Base 토큰 이동: 같은 보관소에 있지만 8일 늦게 올라와요 (필요한 칸만 하루 0.3~0.9GB). 그사이 날은 공개 노드(base-rpc.publicnode.com)의 기록으로 세요. 2026-12-18과 12-20 이틀을 두 가지로 세어 보니 코인 108개의 값이 모두 같았어요
- 거래소 지갑: 이 저장소의 cexw.js (W, F, O는 모든 토큰, P는 토큰마다)
- 가격: 바이낸스가 공개하는 하루치 1시간봉 (data.binance.vision). 다음 날 저녁 8시쯤 올라와요
- 코인 목록: tools/flow-coins.json {코인: [바이낸스 선물, 이더리움 토큰 주소, 소수 자리, 유통량, Base 토큰 주소, Base 소수 자리]}. 뒤의 둘은 Base에도 있는 코인만 있고, Base에만 있는 코인은 이더리움 주소가 ''예요.
  일주일에 한 번 CoinGecko로 새 코인과 유통량을 고쳐요. 이 파일에 새로 적은 코인과 Base 주소는 다음 계산 때 바로 들어가요

결과
- flow/코인.json   {b, a 토큰 주소, ba Base 토큰 주소(있을 때만), s 유통량, d 첫날, i [하루에 들어온 양], o [나간 양], p [Base를 못 세어 이더리움 것만 적은 날](있을 때만)} 1년 치. 두 체인에 다 있으면 더한 양. 날짜는 UTC 기준 하루(한국 시간 오전 9시부터 다음 날 9시), 못 센 날은 null
- flow.json       {v, t 계산한 시각, d 마지막 날, n 코인 수, ev 최근 14일의 입금 폭증, c {코인: [평소 하루 입금, 마지막 날 입금, 마지막 날 출금 (유통량의 %), 토큰 주소 앞 8자리(이더리움, 없으면 Base)]}}. c와 n에는 거래소로 꾸준히 드나드는 코인만
- flow-log.json   {v, t, d, ev 1년 치 입금 폭증}
- coins.json      {t 고친 때, w 지갑 목록의 지문, k 계산 코드와 코인 목록 파일의 지문, c 코인 목록, m 1년 치를 세다가 시간이 다 돼서 다음에 이어서 셀 것이 남았을 때 1}

입금 폭증(ev): 하루에 거래소로 들어온 양이 그 코인 평소(앞 30일의 가운데 값)의 10배와 유통량의 1%를 넘은 날. 한 번 적은 것은 나중에 유통량이 바뀌어도 고치지 않아요.
{b, s 바이낸스 선물(코인USDT가 아닐 때만), d 날짜, i 들어온 양 %, x 평소의 몇 배, o 나간 양 %, r 그날 가격이 움직인 %, l·h·c 다음 날 05시(UTC)부터 사흘의 저점·고점·끝 %}. 가격 칸은 가격 파일이 올라온 뒤에 채워요
"""
import csv, datetime as dt, hashlib, http.client, io, json, os, re, statistics, sys, time, urllib.error, urllib.request, zipfile
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

ARC = 'https://aws-public-blockchain.s3.us-east-2.amazonaws.com/'
BNL = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision'
CG = 'https://api.coingecko.com/api/v3/'
RPC = ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org', 'https://1rpc.io/eth']
BRPC = ['https://base-rpc.publicnode.com']   # Base 공개 노드. 기록을 한 달쯤만 주고, 한 번에 5만 블록과 토큰 10개까지 물을 수 있어요
EVT = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef'   # 토큰 이동(Transfer) 기록의 표지
KEEP, NEW, X, S, MED, WAIT, HOLD = 365, 60, 10, 1, 30, 5, 72   # 1년 치, 새 코인은 60일 치부터, 10배, 1%, 앞 30일, 5시간 뒤부터 72시간
CUT, STOP = 45 * 60, 70 * 60   # 깃허브 작업의 90분 안에 끝나게: 보관소 파일은 45분까지만 새로 세기 시작하고, 공개 노드는 70분에 그만둬요. 못 센 날은 다음 계산 때 이어서 세요
T0 = time.time()
LEAVE = re.compile('USD|EUR|XAU|PAXG|^BNB$')   # 스테이블코인, 금, 이더리움에 껍데기만 남은 것은 새로 더하지 않아요
# 체인마다 보관소의 폴더, 받을 칸 넷(토큰, 보낸 곳, 받은 곳, 양), 주소 앞에 붙는 글자. 이더리움은 주소가 32바이트로, 양이 가장 작은 단위로 적혀 있고 Base는 양에 소수 자리가 이미 반영돼 있어요
SRC = {'eth': ('v1.0/eth/token_transfers/', ['token_address', 'from_address', 'to_address', 'value'], '0x' + '0' * 24),
       'base': ('v1.1/sonarx/base/transfers/', ['TOKEN_ADDRESS', 'FROM_ADDRESS', 'TO_ADDRESS', 'VALUE'], '0x')}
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
    """체인 ch에서 하루(d) 동안 coins {주소: 코인}이 거래소로 들어오고 나간 양 {코인: [들어옴, 나감]}. 이더리움은 토큰의 가장 작은 단위, Base는 코인 개수"""
    import numpy as np, pyarrow as pa, pyarrow.compute as pc, pyarrow.parquet as pq
    ch, d, coins, G, P = job; path, COLS, pre = SRC[ch]; pa.set_cpu_count(2); part = lambda k, a, b: get(ARC + k, {'Range': f'bytes={a}-{b}'})
    pad = lambda a: pre + a
    ga, gn = pa.array([pad(a) for a in G]), np.array([*G.values(), -1]); pa_, pk = pa.array(sorted({pad(a[8:]) for a in P})), pa.array([a[:8] + pad(a[8:]) for a in P]); pn = np.array([*P.values(), -1])
    toks = list(coins); at = {a: n for n, a in enumerate(toks)}; t8 = np.array([a[2:10] for a in toks], dtype=object); sums = np.zeros((len(toks), 2))
    def who(col, tok):   # 거래소 번호, 거래소가 아니면 -1
        e = gn[np.asarray(pc.fill_null(pc.index_in(col, value_set=ga), -1))].copy(); w = np.flatnonzero(np.asarray(pc.is_in(col, value_set=pa_)) & (e < 0))
        if len(w): e[w] = pn[np.asarray(pc.fill_null(pc.index_in(pc.binary_join_element_wise(pa.array(t8[tok[w]]), col.take(pa.array(w)), ''), value_set=pk), -1))]
        return e
    files = listing(ARC, f'{path}date={d}/')
    if not files: return ch, d, None
    for k, size in files:
        z = min(size, 1 << 17); tail = part(k, size - z, size - 1); n = int.from_bytes(tail[-8:-4], 'little') + 8
        if n > z: z = min(size, n); tail = part(k, size - z, size - 1)   # 파일 끝의 차례표가 더 길 때
        f = Ranges(size); f.parts = [(size - z, tail)]; m = pq.read_metadata(f); need = []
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
                c0, c1, c2, c3 = (b.column(c) for c in COLS)   # 파일마다 칸 순서가 달라서 이름으로 골라요
                tok = np.array([*(at.get(x, -1) for x in c0.dictionary.to_pylist()), -1])[np.asarray(pc.fill_null(c0.indices, -1))]; v = np.asarray(c3); w = np.flatnonzero((tok >= 0) & (v > 0))
                if not len(w): continue
                q = pa.array(w); tok = tok[w]; v = v[w]; x, y = who(c1.take(q), tok), who(c2.take(q), tok)
                for j, on in ((0, (x < 0) & (y >= 0)), (1, (x >= 0) & (y < 0))): np.add.at(sums[:, j], tok[on], v[on])
    return ch, d, {coins[a]: [float(x) for x in sums[n]] for a, n in at.items()}


def count_day(job):
    """count와 같아요. Base는 하루에 받는 파일이 훨씬 많아서, 두 번 해 보고 안 되는 날은 비워 두고(None) 다음 계산 때 다시 세요. 이더리움은 전처럼 거기서 멈춰요"""
    for n in range(2):
        try: return count(job)
        except Exception as e:
            if job[0] == 'eth': raise
            print(job[0], job[1], '다시 해 봐요:' if not n else '못 세었어요:', repr(e)[:160], flush=True); time.sleep(20 * (1 - n))
    return job[0], job[1], None


# ---- Base의 최근 며칠 (공개 노드) ----
def rpc(method, params, tries=6):
    """Base 공개 노드에 묻기. 한도에 걸리거나 끊기면 잠깐 쉬고 다시 물어요. 계산을 시작한 지 70분이 지나면 더 묻지 않아요"""
    for n in range(tries):
        if time.time() - T0 > STOP: raise TimeoutError('시간이 다 됐어요')
        for u in BRPC:
            try:
                r = json.loads(get(u, {'content-type': 'application/json'}, json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': method, 'params': params}).encode(), tries=1))
                if r.get('result') is not None: return r['result']
                err = RuntimeError(str(r.get('error'))[:200])
            except (OSError, http.client.HTTPException, TypeError, ValueError, AttributeError) as e: err = e
        if n < tries - 1: time.sleep(3 * (n + 1))
    raise err


def base_blocks(days):
    """Base에서 날마다 {날: (그날의 첫 블록, 다음 날의 첫 블록)}. 블록 시각을 보고 반씩 좁혀 가며 찾아요"""
    ts = lambda b: int(rpc('eth_getBlockByNumber', [hex(b), False])['timestamp'], 16); top = int(rpc('eth_blockNumber', []), 16); t1 = ts(top); sec = max((t1 - ts(top - 20000)) / 20000, .01); cut = {}
    def first(t):
        if t > t1: raise ValueError('아직 끝나지 않은 날')
        hi, lo = top, top - int((t1 - t) / sec * 1.1) - 20000
        while ts(lo) >= t: lo -= 200000
        while hi - lo > 1:
            m = (lo + hi) // 2
            if ts(m) >= t: hi = m
            else: lo = m
        return hi
    out = {}
    for d in days:
        t = (day_of(d) - dt.date(1970, 1, 1)).days * 86400
        try: out[d] = tuple(cut.get(x) or cut.setdefault(x, first(x)) for x in (t, t + 86400))
        except Exception as e: print('Base', d, '블록을 못 찾았어요:', repr(e)[:120], flush=True)   # 노드가 기록을 지운 옛날이면 건너뛰어요
    return out


def count_node(job):
    """Base 하루치를 공개 노드의 이동 기록으로 세요. coins {주소: [코인, 소수 자리]}, 블록 a부터 b 앞까지. 거래소 지갑이 받은 것과 보낸 것을 따로 물어요"""
    d, coins, G, P, a, b = job; toks = sorted(coins); sums = {t: [0, 0] for t in toks}; pad = lambda w: '0x' + '0' * 24 + w
    def logs(q, x, y):   # 블록 x부터 y 앞까지. 답이 너무 많다는 등으로 끝내 못 받으면 구간을 반으로 나눠서 다시 물어요
        try: return rpc('eth_getLogs', [{**q, 'fromBlock': hex(x), 'toBlock': hex(y - 1)}], 4)
        except Exception:
            if y - x < 5000: raise
            return logs(q, x, (x + y) // 2) + logs(q, (x + y) // 2, y)
    try:
        for g in range(0, len(toks), 10):
            grp = toks[g:g + 10]; own = {t[2:10] for t in grp}; W = [pad(w) for w in G] + sorted({pad(k[8:]) for k in P if k[:8] in own})
            for w in range(0, len(W), 2000):   # 지갑 4,000곳까지는 한 번에 받아 주는 것을 봤어요 (2026-12-31)
                for x in range(a, b, 50000):
                    for j, topics in ((0, [EVT, None, W[w:w + 2000]]), (1, [EVT, W[w:w + 2000]])):
                        for l in logs({'address': grp, 'topics': topics}, x, min(x + 50000, b)):
                            if len(l['topics']) != 3 or l.get('removed'): continue
                            t = l['address'].lower(); f, to = l['topics'][1][26:].lower(), l['topics'][2][26:].lower(); v = int(l['data'][:66], 16) if len(l['data']) > 2 else 0; ex = lambda w: w in G or t[2:10] + w in P
                            if v and ex((to, f)[j]) and not ex((f, to)[j]): sums[t][j] += v
    except Exception as e: print('Base', d, '공개 노드에서 못 받았어요:', repr(e)[:120], flush=True); return 'base', d, None
    return 'base', d, {coins[t][0]: [v / 10 ** coins[t][1] for v in s] for t, s in sums.items()}


# ---- 입금 폭증 ----
def usual(I, O, s, k):
    """k번째 날 전 30일의 평소 하루 입금(가운데 값). 이더리움에서 거래소로 드나드는 일이 드문 코인은 None: 평소 값이 0에 가까워서 조금만 들어와도 몇백 배가 돼요.
    이동 있는 날이 60%, 드나든 양의 가운데 값이 유통량의 0.01%는 돼야 해요"""
    w = [(a, b) for a, b in zip(I[max(0, k - MED):k], O[max(0, k - MED):k]) if a is not None]; both = [a + b for a, b in w]
    if len(w) >= 12 and statistics.median(both) >= s * 1e-4 and sum(b > 0 for b in both) >= len(w) * .6: return statistics.median(a for a, _ in w)


def surges(I, O, s, days, BI=None, BO=None):
    """들어온 양 I, 나간 양 O(하루씩, 못 센 날은 None), 유통량 s, 볼 날 번호 days → [(날 번호, 들어온 %, 몇 배, 나간 %)]. 그날 전까지의 값만 써요. BI, BO를 주면 평소 값은 거기서 계산해요"""
    out = []
    for k in days:
        m = usual(BI or I, BO or O, s, k)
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
def base_token(a, cap, up=[1]):
    """Base 토큰의 소수 자리. 체인에 찍힌 양이 그 코인 총발행량의 스무 배를 넘으면 다른 토큰이 잘못 연결된 것이라 None (CoinGecko의 SAND는 11만 배였고, 나머지는 모두 14배 아래였어요).
    공개 노드에 닿지 않으면 그 뒤로는 묻지 않아요 (up을 비워 둬요). 못 본 코인은 다음 주에 다시 봐요"""
    if not up: return None
    try: n, t = (int(rpc('eth_call', [{'to': a, 'data': q}, 'latest'], 2), 16) for q in ('0x313ce567', '0x18160ddd'))
    except (OSError, http.client.HTTPException): up.clear(); return None
    except Exception: return None
    return n if n <= 36 and t / 10 ** n <= 20 * cap else None


def refresh(C, px, last):
    """새로 생긴 바이낸스 선물 중 이더리움이나 Base의 토큰을 더하고 유통량을 고쳐요. 있던 코인이 Base에도 있으면 그 주소를 붙여요. 심볼만 같은 다른 코인을 고르지 않게 가격까지 맞춰 봐요. 못 받으면 쓰던 목록 그대로"""
    cg = lambda q: json.loads(get(CG + q, tries=4, wait=30)); top = []
    for p in range(1, 7): top += cg(f'coins/markets?vs_currency=usd&order=market_cap_desc&per_page=250&page={p}'); time.sleep(15)
    ok = lambda a: a if re.fullmatch(r'0x[0-9a-f]{40}', a) else ''
    adr = {x['id']: [ok(str((x.get('platforms') or {}).get(k) or '').lower()) for k in ('ethereum', 'base')] for x in cg('coins/list?include_platform=true')}
    by, sup, twin = {}, {}, {}
    for x in top:
        a, ba = adr.get(x['id'], ('', '')); s = x['circulating_supply'] or 0; cap = max(s, x.get('total_supply') or 0, x.get('max_supply') or 0)
        if a or ba: by.setdefault(str(x['symbol']).upper(), []).append((x['current_price'] or 0, a, s, ba, cap)); sup[a or ba] = s
        if a and ba: twin[a] = (ba, cap)
    N = {}
    for b, r in C.items():
        k = r[1] or r[4]; r = [*r[:3], sig(sup[k], 6) if sup.get(k) else r[3], *r[4:]]
        if len(r) < 6 and r[1] in twin:   # 이더리움으로 보던 코인이 Base에도 있을 때
            n = base_token(*twin[r[1]])
            if n is not None: r += [twin[r[1]][0], n]; print('Base 주소', b, r[4], flush=True)
        N[b] = r
    seen = {y for y, *_ in C.values()}; live = iso(last)
    for p in listing(BNL, 'data/futures/um/daily/klines/', '/'):
        y = p.split('/')[-2]; m = re.fullmatch(r'(1000000|10000|1000|1M)?([A-Z0-9]+?)USDT', y)
        if not m or y in seen or m[2] in N or m[2] not in by or LEAVE.search(m[2]): continue
        k = {None: 1, '1M': 1e6}.get(m[1]) or float(m[1]); H = px.day(y, live)
        if not H: continue   # 거래가 끝난 선물
        c = H[max(H)][2] / k; z = [q for q in by[m[2]] if q[0] and .7 < q[0] / c < 1.4 and q[2]]
        if not z: continue
        a, s, ba, cap = min(z, key=lambda q: abs(q[0] / c - 1))[1:]; n = None
        for u in RPC if a else ():
            try: n = int(json.loads(get(u, {'content-type': 'application/json'}, json.dumps({'jsonrpc': '2.0', 'id': 1, 'method': 'eth_call', 'params': [{'to': a, 'data': '0x313ce567'}, 'latest']}).encode(), tries=2))['result'], 16); break
            except (OSError, KeyError, TypeError, ValueError): n = None
        bn = base_token(ba, cap) if ba else None
        if a and (n is None or n > 36) or not a and bn is None: continue   # 이더리움 소수 자리를 못 받았으면 다음 주에 다시 봐요
        N[m[2]] = [y, a, n or 0, sig(s, 6)] + ([ba, bn] if bn is not None else []); print('새 코인', m[2], y, a or ba, flush=True)
    return N


# ---- 새로 셀 것이 있는지 ----
code = lambda: hashlib.sha256(b''.join(open(f'{HERE}/{f}', 'rb').read() for f in ('flow.py', 'flow-coins.json'))).hexdigest()[:12]
px_last = lambda t: t.date() - dt.timedelta(1 if t.hour >= 12 else 2)   # 그 시각(UTC)에 가격 파일이 있을 만한 마지막 날


def look(out):
    """지난 계산 뒤로 새로 셀 것이 생겼으면 그 까닭, 아니면 ''. 깃허브가 예약을 몇 시간씩 늦게 시작해서 한 시간마다 걸어 두고, 대개는 여기서 끝내요"""
    try: f, c = (json.load(open(f'{out}/{x}', encoding='utf-8')) for x in ('flow.json', 'coins.json'))
    except (OSError, ValueError): return '지난 결과가 없음'
    now, was = dt.datetime.now(dt.UTC), dt.datetime.fromtimestamp(f['t'] / 1000, dt.UTC)
    if c['w'] != wallets(open(HERE + '/../cexw.js', encoding='utf-8').read())[2]: return '거래소 지갑 목록이 바뀜'
    if c.get('k') != code(): return '계산 코드나 코인 목록이 바뀜'
    for k in range(1, 4):
        d = iso(now.date() - dt.timedelta(k))
        if d > f['d'] and listing(ARC, f'{SRC["eth"][0]}date={d}/'): return d + ' 이동 기록이 올라옴'
    if px_last(now) > px_last(was): return '가격이 올라올 때가 됨'
    if now - was > dt.timedelta(hours=3):   # 못 센 날은 세 시간에 한 번만 다시 해 봐요
        if c.get('m'): return '1년 치를 세다 만 것이 남음'
        for x in sorted(os.listdir(out + '/flow')):
            o = json.load(open(f'{out}/flow/{x}', encoding='utf-8'))
            if o.get('p') or None in o['i'][-10:]: return f'{x[:-5]}에 못 센 날이 있음'
    return ''


def main(out):
    global T0; t0 = T0 = time.time(); os.makedirs(out + '/flow', exist_ok=True); js = open(HERE + '/../cexw.js', encoding='utf-8').read(); G, P, mark = wallets(js); px = Prices()
    read = lambda f, d=None: json.load(open(f'{out}/{f}', encoding='utf-8')) if os.path.exists(f'{out}/{f}') else d
    def write(f, o): open(f'{out}/{f}', 'w', encoding='utf-8').write(json.dumps(o, ensure_ascii=False, separators=(',', ':')))
    now = dt.datetime.now(dt.UTC); have = [k for k in range(1, 4) if listing(ARC, f'{SRC["eth"][0]}date={iso(now.date() - dt.timedelta(k))}/')]
    if not have: raise SystemExit('최근 사흘치 이동 기록이 아직 없어요')
    end = now.date() - dt.timedelta(have[0]); start = end - dt.timedelta(KEEP - 1); last = px_last(now)
    seed = json.load(open(HERE + '/flow-coins.json', encoding='utf-8')); meta = read('coins.json') or {'t': 0, 'w': mark, 'c': seed}; C, tm = meta['c'], meta['t']; fresh = meta['w'] != mark or not (read('flow.json') and read('flow-log.json'))
    more = not fresh and meta.get('m')   # 지난번에 시간이 모자라 1년 치를 다 못 셌으면, 비어 있는 날을 처음부터 마저 세요
    for b, r in seed.items():   # 목록 파일에 새로 적은 코인과 Base 주소는 바로 받아요
        if b not in C: C[b] = r
        elif len(C[b]) < 6 and len(r) > 4: C[b] = [*C[b][:4], *r[4:]]
    if time.time() - tm > 7 * 86400 - 3600:
        try: C, tm = refresh(C, px, last), int(time.time())
        except Exception as e: print('코인 목록은 그대로 써요:', repr(e)[:200], flush=True)
    # 코인마다 빠진 날 찾기. 지갑 목록이 바뀌면 처음부터 다시 세요 (옛 목록으로 센 평소 값과 견주면 안 돼요)
    H, need, todo, soft = {}, {}, {}, {}; D = [iso(start + dt.timedelta(n)) for n in range(KEEP)]; at = {d: k for k, d in enumerate(D)}
    for b, (y, a, n, s, *bb) in C.items():
        ba = bb[0] if bb else ''; o = None if fresh else read(f'flow/{b}.json'); I, O = [None] * KEEP, [None] * KEEP; miss = range(0 if fresh or more else KEEP - NEW, KEEP)
        if o and o['a'] == a and o.get('ba', '') == ba:
            k0 = (day_of(o['d']) - start).days
            for k, (i, q) in enumerate(zip(o['i'], o['o'])):
                if 0 <= k + k0 < KEEP: I[k + k0], O[k + k0] = i, q
            miss = sorted({k for k in range(0 if more else max(0, k0), KEEP) if I[k] is None} | {at[d] for d in o.get('p', ()) if d in at})   # 새 날, 전에 못 센 날, Base 없이 적어 둔 날
        H[b], todo[b], soft[b] = [I, O], miss, {D[k] for k in miss if I[k] is not None}
        for k in miss:
            if a: need.setdefault(('eth', D[k]), {})[a] = b
            if ba: need.setdefault(('base', D[k]), {})[ba] = b
    # Base는 보관소에 올라온 날은 파일로, 아직 안 올라온 최근 며칠은 공개 노드로 세요
    late = {p[-11:-1] for p in listing(ARC, SRC['base'][0], '/')} if any(ch == 'base' for ch, _ in need) else set()
    late = {d for d in late if iso(day_of(d) + dt.timedelta(1)) in late}   # 맨 끝 날은 아직 올라오는 중일 수 있어서, 다음 날 것이 보일 때부터 써요
    node = sorted(d for ch, d in need if ch == 'base' and d not in late and d > iso(end - dt.timedelta(30))); got = {}   # 공개 노드는 한 달쯤만 기록을 줘요
    print(f'{len(C)}개 코인, {D[0]}~{D[-1]}, 셀 날 {len({d for _, d in need})}일 (그중 Base를 공개 노드로 세는 날 {len(node)}일)', flush=True)
    jobs = [(ch, d, c, G, P) for (ch, d), c in sorted(sorted(need.items(), key=lambda x: x[0][1], reverse=True), key=lambda x: x[0][0] != 'eth') if ch == 'eth' or d in late]; cut = 0
    with ProcessPoolExecutor(min(3, os.cpu_count() or 1)) as ex:   # 이더리움 먼저, 그다음 Base를 최근 날부터. 시간이 다 되면 아직 시작하지 않은 옛날 날은 다음 계산으로 넘겨요
        F = [ex.submit(count_day, j) for j in jobs]
        for n, f in enumerate(F):
            if not cut and time.time() - t0 > CUT: cut = sum(g.cancel() for g in F[n:])
            if f.cancelled(): continue
            try: ch, d, R = f.result(); got[ch, d] = R
            except BaseException: [g.cancel() for g in F]; raise   # 이더리움 하루를 못 세면 남은 날을 기다리지 않고 멈춰요
            if n % 30 == 0: print(ch, d, f'{time.time() - t0:.0f}초', flush=True)
    if cut: print(f'시간이 다 돼서 {cut}일 치는 다음 계산 때 세요', flush=True)
    if node:
        try: B = base_blocks(node)
        except Exception as e: B = {}; print('Base 공개 노드를 쓰지 못했어요:', repr(e)[:200], flush=True)
        with ThreadPoolExecutor(3) as ex:
            for ch, d, R in ex.map(count_node, [(d, {a: [b, C[b][5]] for a, b in need['base', d].items()}, G, P, *B[d]) for d in node if d in B]): got[ch, d] = R
        print(f'Base 최근 {len(node)}일 {time.time() - t0:.0f}초', flush=True)
    for b, r in C.items():   # 두 체인에 다 있는 코인은 더해서 적어요. Base만 못 센 날은 이더리움 것만 먼저 적어 두고(p) 다음에 둘 다 다시 세요
        src = [('eth', 10 ** r[2])] * bool(r[1]) + [('base', 1)] * (len(r) > 4)
        for k in todo[b]:
            v = [(got.get((ch, D[k])) or {}).get(b) for ch, _ in src]; part = len(v) == 2 and v[0] and not v[1]
            if v and all(v) or part: H[b][0][k], H[b][1][k] = (sig(sum(x[j] / q for x, (_, q) in zip(v, src) if x)) for j in (0, 1)); (soft[b].add if part else soft[b].discard)(D[k])
    ev, now_c = [] if fresh else [e for e in read('flow-log.json')['ev'] if e['d'] >= D[0]], {}; had = {(e['b'], e['d']) for e in ev}
    for b, (I, O) in H.items():
        y, s = C[b][0], C[b][3]; sym = {} if y == b + 'USDT' else {'s': y}
        # Base 없이 적어 둔 날은 평소 값을 셈할 때 빼요 (그 값은 작아서, 넣으면 다 센 날이 몇십 배로 보여요). 그런 날 자체는 최근 열흘 것만 판정하고, 옛날 것은 다 센 뒤에 판정해요
        BI, BO = ([None if D[k] in soft[b] else v for k, v in enumerate(Z)] for Z in (I, O)) if soft[b] else (I, O); m = usual(BI, BO, s, KEEP - 1)
        days = [k for k in (range(KEEP) if more else todo[b]) if k >= KEEP - 10 or D[k] not in soft[b]]
        ev += [{'b': b, **sym, 'd': D[k], 'i': sig(i, 3), 'x': sig(x, 3), 'o': sig(o, 3)} for k, i, x, o in surges(I, O, s, days, BI, BO) if (b, D[k]) not in had]
        if I[-1] is not None and m is not None: now_c[b] = [*(sig(v / s * 100, 3) for v in (m, I[-1], O[-1])), (C[b][1] or C[b][4])[2:10]]
        k0 = next((k for k, a in enumerate(I) if a is not None), KEEP)
        if k0 < KEEP: write(f'flow/{b}.json', {'b': b, 'a': C[b][1], **({'ba': C[b][4]} if len(C[b]) > 4 else {}), 's': s, 'd': D[k0], 'i': I[k0:], 'o': O[k0:], **({'p': sorted(soft[b])} if soft[b] else {})})
    old = '' if fresh or more else iso(end - dt.timedelta(NEW + 15))
    with ThreadPoolExecutor(16) as ex: list(ex.map(lambda e: fill(e, C[e['b']][0], px, last, old), ev))
    ev.sort(key=lambda e: (e['d'], e['i']), reverse=True); head = {'v': 1, 't': int(time.time() * 1000), 'd': D[-1]}
    write('flow-log.json', {**head, 'ev': ev}); write('flow.json', {**head, 'n': len(now_c), 'ev': [e for e in ev if e['d'] > iso(end - dt.timedelta(14))], 'c': now_c}); write('coins.json', {'t': tm, 'w': mark, 'k': code(), 'c': C, **({'m': 1} if cut else {})})
    print(f'끝: {len(now_c)}개 코인, 입금 폭증 {len(ev)}건 (마지막 날 {sum(e["d"] == D[-1] for e in ev)}건), Base를 못 세어 이더리움 것만 적은 날 {len({d for x in soft.values() for d in x})}일, {time.time() - t0:.0f}초')


if __name__ == '__main__':
    if sys.argv[2:] == ['look']: print(look(sys.argv[1]), end='')
    else: main(sys.argv[1] if len(sys.argv) > 1 else 'out')
