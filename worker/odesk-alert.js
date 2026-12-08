/* 온체인 데스크 폰 알림 워커 (Cloudflare Workers, 무료 플랜)
   - 1분마다(cron) 시세·펀딩비·김프·지갑·급등 준비 신호를 확인해서 조건이 맞으면 텔레그램으로 보냄
   - 필요한 설정 (Cloudflare 대시보드 → 워커 → Settings)
     · Secret   TG_TOKEN : 텔레그램 봇 토큰 (BotFather에서 받음)
     · Variable CONFIG   : 사이트의 '폰 알림' 설정 JSON (README 참고)
     · KV 바인딩 STATE   : 아무 KV 네임스페이스 (같은 알림 반복 방지·알림선·일지 요약 저장)
     · Secret   SITE_KEY : 아무 긴 문자열. 사이트가 알림선·일지 요약을 올릴 때 쓰는 비밀번호
     · Trigger  Cron     : * * * * *
   - 브라우저로 https://<워커주소>/test 를 열면 테스트 메시지를 보냄 */
const UA = typeof document === 'undefined' ? { 'user-agent': 'odesk-alert/1.0' } : {}; // 브라우저 미리보기에선 헤더 생략
async function j(u, n = 0) { const r = await fetch(u, { headers: UA });
  if (r.status === 429 && n < 2) { await new Promise(f => setTimeout(f, 1500 * (n + 1))); return j(u, n + 1); } /* 업비트 초당 제한: 잠깐 쉬고 다시 */ if (!r.ok) throw new Error(u.split('?')[0] + ' HTTP ' + r.status); return r.json(); }
const fmt = n => { const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : a >= 1 ? n.toFixed(2) : n.toPrecision(4); };

async function tg(env, cfg, text) {
  if (!env.TG_TOKEN || !cfg.chat) throw new Error('TG_TOKEN 또는 chat id 없음');
  const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ chat_id: cfg.chat, text, disable_web_page_preview: true })
  });
  if (!r.ok) throw new Error('telegram HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200));
}
/* 같은 키는 coolMin 분 안에 한 번만 */
async function once(env, key, coolMin) {
  if (!env.STATE) return true;
  const v = await env.STATE.get('c:' + key);
  if (v && Date.now() - +v < coolMin * 60e3) return false;
  await env.STATE.put('c:' + key, String(Date.now()), { expirationTtl: Math.max(60, coolMin * 120) });
  return true;
}

async function checkPrice(env, cfg, out) {
  const coins = cfg.coins || []; if (!coins.length || !(cfg.move > 0 || cfg.fund > 0)) return;
  const t = await j('https://api.bybit.com/v5/market/tickers?category=linear');
  const by = new Map(t.result.list.map(x => [x.symbol, x]));
  for (const b of coins) {
    let x = null, m = 1;
    for (const [p, k] of [['', 1], ['1000', 1e3], ['10000', 1e4]]) { x = by.get(p + b + 'USDT'); if (x) { m = k; break; } }
    if (!x) continue;
    const c = +x.price24hPcnt * 100, f = +x.fundingRate * 100, p = +x.lastPrice / m;
    if (cfg.move > 0 && Math.abs(c) >= cfg.move && await once(env, 'mv:' + b + ':' + Math.sign(c) + ':' + Math.floor(Math.abs(c) / cfg.move), cfg.cool || 60))
      out.push(`📈 ${b} 24시간 ${c >= 0 ? '+' : ''}${c.toFixed(1)}% · $${fmt(p)}`);
    if (cfg.fund > 0 && Math.abs(f) >= cfg.fund && await once(env, 'fd:' + b + ':' + Math.sign(f), cfg.cool || 60))
      out.push(`💸 ${b} 펀딩비 ${f >= 0 ? '+' : ''}${f.toFixed(4)}% (Bybit)`);
  }
}

async function checkKimp(env, cfg, out) {
  if (!(cfg.kimp > 0)) return;
  const coins = cfg.kimpCoins?.length ? cfg.kimpCoins : cfg.coins || []; if (!coins.length) return;
  const want = new Set(coins);
  const [all, fx, t] = await Promise.all([
    j('https://api.upbit.com/v1/ticker/all?quote_currencies=KRW'), // 원화마켓 전체를 한 번에 (요청 1번)
    j('https://open.er-api.com/v6/latest/USD').then(d => d.rates.KRW),
    j('https://api.bybit.com/v5/market/tickers?category=spot')
  ]);
  const up = all.filter(u => want.has(u.market.slice(4)));
  const by = new Map(t.result.list.map(x => [x.symbol, +x.lastPrice]));
  for (const u of up) {
    const b = u.market.slice(4), g = by.get(b + 'USDT'); if (!g) continue;
    const k = (u.trade_price / (g * fx) - 1) * 100;
    if (Math.abs(k) >= cfg.kimp && await once(env, 'kp:' + b + ':' + Math.sign(k), cfg.cool || 60))
      out.push(`🇰🇷 ${b} 김프 ${k >= 0 ? '+' : ''}${k.toFixed(2)}% · 업비트 ${u.trade_price.toLocaleString()}원`);
  }
}

async function checkWallets(env, cfg, out, errs) {
  for (const w of cfg.wallets || []) {
    try {
      const d = await j(`https://${w.chain}.blockscout.com/api/v2/addresses/${w.addr}/token-transfers`);
      const items = (d.items || []).filter(x => !x.token?.is_scam); if (!items.length) continue;
      const key = 'w:' + w.chain + ':' + w.addr.toLowerCase();
      const last = (env.STATE ? +(await env.STATE.get(key) || 0) : 0) || env.SINCE || 0;
      const newest = Date.parse(items[0].timestamp);
      if (env.STATE) await env.STATE.put(key, String(Math.max(last, newest)));
      if (!last) continue; // 처음 한 번은 기준점만 저장
      const me = w.addr.toLowerCase();
      for (const x of items.filter(x => Date.parse(x.timestamp) > last).reverse()) {
        const outg = x.from.hash.toLowerCase() === me, o = outg ? x.to : x.from;
        const q = +(x.total?.value || 0) / 10 ** +(x.total?.decimals || 18);
        const p = x.token?.exchange_rate ? +x.token.exchange_rate : null;
        const tags = o?.metadata?.tags || [];
        const cex = tags.some(t => /^(exchange|cex|hot-wallet)$/.test(t.slug));
        const nm = tags.find(t => t.tagType === 'name')?.name || o?.name || o.hash.slice(0, 8);
        if (outg || (cfg.walletIn && p)) // 받은 것은 가격 있는 토큰만 (스팸 에어드랍 제외)
          out.push(`${outg ? (cex ? '🚨 거래소 입금' : '↗ 보냄') : '↙ 받음'} ${w.label || w.addr.slice(0, 8)}: ${fmt(q)} ${x.token?.symbol || ''}${p ? ` ($${fmt(q * p)})` : ''} ${outg ? '→' : '←'} ${nm}`);
      }
    } catch (e) { errs.push((w.label || w.addr) + ': ' + e.message); }
  }
}


/* ---- 급등 준비 신호 + 무효화 (사이트와 같은 조건·같은 기준) ----
   무료 플랜 요청 수 제한(50) 때문에 1분에 6개 코인씩 돌아가며 점검. 상위 30개면 5분에 한 바퀴. */
const LEV = [[10, .25], [20, .25], [25, .2], [50, .2], [100, .1]], MMR = .005;
function clusters(st, cs, price) { let up = 0, dn = 0;
  for (let i = 1; i < st.length; i++) { const a = st[i], d = (a.open_interest_usd || 0) - (st[i - 1].open_interest_usd || 0); if (d <= 0) continue; const p = +a.mark_price; if (!p) continue;
    const r = a.lsr_account || 1, ls = r / (1 + r); let mn = Infinity, mx = -Infinity; for (const c of cs) if (c.t >= a.time) { mn = Math.min(mn, +c.l); mx = Math.max(mx, +c.h); }
    for (const [lev, w] of LEV) { const lp = p * (1 - 1 / lev + MMR), sp = p * (1 + 1 / lev - MMR);
      if (!(mn <= lp) && lp >= price * .92 && lp < price) dn += d * ls * w;
      if (!(mx >= sp) && sp <= price * 1.08 && sp > price) up += d * (1 - ls) * w; } }
  return { up, dn }; }
function sigCond(d, P) { const C = [
  d.doi != null && d.c24 != null ? (Math.abs(d.c24) <= P.c24 && d.doi >= P.oi) : null,
  d.fr != null ? d.fr < P.fr : null,
  d.cvd != null ? (P.cvd === '24' ? d.cvd > 0 : d.cvd > 0 && d.cvd4 > 0) : null,
  d.up != null ? (d.up > 0 && d.up >= d.dn * P.ratio) : null,
  d.pos != null ? d.pos <= P.pos / 100 : null].map((v, i) => P.on[i] ? v : null);
  return { C, hits: C.filter(x => x === true).length }; }
/* 사이트와 같은 데이터: 바이낸스 선물 1시간 봉(시장가 매수 금액) + Bybit 미결제약정·롱숏 계정 비율. 바이낸스가 막히거나 없으면 Gate.io */
const STABLE_RE = /^(USDC|USD1|FDUSD|USDE|SUSDE|TUSD|DAI|USDD|PYUSD|RLUSD|USDP|BUSD|USDS|USD0|USDG|USDQ|USDF|USDT0|EURC|EURI|EURT|AEUR|XUSD|LISUSD|FRAX|GHO|CRVUSD)$/;
const isStable = x => { if (STABLE_RE.test(String(x.symbol).replace(/USDT$/, ''))) return true; const p = +x.lastPrice, h = +x.highPrice24h, l = +x.lowPrice24h; return p > .98 && p < 1.02 && l > 0 && (h - l) / l < .01; };
const symScale = s => { const m = String(s).match(/^(1000000|10000|1000)(?=[A-Z])|(1000000|10000|1000)USDT$/); return m ? +(m[1] || m[2]) : 1; };
const symBase = s => String(s).replace(/USDT$/, '').replace(/^(1000000|10000|1000)|(1000000|10000|1000)$/g, '');
const BIN_ALIAS = { PUMPFUNUSDT: 'PUMPUSDT' };
const binSym = s => { if (BIN_ALIAS[s]) return BIN_ALIAS[s]; const k = symScale(s); return k > 1 ? k + symBase(s) + 'USDT' : String(s); };
let GM = null, SRCS = {};
/* ---- 신호 기록(siglog): 워커가 본 모든 신호를 시각·가격과 함께 KV에 남김. 사이트를 안 열어도 이력이 쌓이고, /siglog 로 가져감.
   한 번 실행에 KV 쓰기는 한 번만(무료 플랜 하루 1,000회 제한). CONFIG에 log:false면 끔. 미리보기(DRY)에서는 안 적음 ---- */
let EVQ = [];
const LOG_MAX = 3000;
const logEv = (ev) => { EVQ.push({ ...ev, t: Date.now() }); };
const r2 = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
async function flushLog(env, cfg) {
  const Q = EVQ; EVQ = []; if (!Q.length || !env.STATE || env.DRY || cfg.log === false) return 0;
  const L = JSON.parse(await env.STATE.get('siglog') || '[]'); L.unshift(...Q.reverse());
  await env.STATE.put('siglog', JSON.stringify(L.slice(0, LOG_MAX))); return Q.length;
}
async function flow(sym, sc, b, oiList) { const H = 3600e3;
  try { const K = await j(`https://fapi.binance.com/fapi/v1/klines?symbol=${binSym(sym)}&interval=1h&limit=48`); if (!Array.isArray(K) || K.length < 5) throw new Error('바이낸스 없음');
    const lr = await j(`https://api.bybit.com/v5/market/account-ratio?category=linear&symbol=${sym}&period=1h&limit=50`).then(d => new Map((d.result?.list || []).map(x => [+x.timestamp, +x.sellRatio ? +x.buyRatio / +x.sellRatio : 1]))).catch(() => new Map());
    const OI = new Map(oiList.map(x => [+x.timestamp, +x.openInterest])); let po = null, pl = 1; const st = [], cs = [];
    for (const k of K) { const t = k[0], c = +k[4], mp = c / sc, qv = +k[7], tbq = +k[10]; const oi = OI.get(t + H) ?? OI.get(t) ?? po; if (oi != null) po = oi; const r = lr.get(t + H) ?? lr.get(t) ?? pl; pl = r;
      st.push({ time: t / 1000, open_interest_usd: po != null ? po * c : 0, lsr_account: r, mark_price: mp, long_taker_size: mp ? tbq / mp : 0, short_taker_size: mp ? (qv - tbq) / mp : 0 }); cs.push({ t: t / 1000, h: +k[2] / sc, l: +k[3] / sc }); }
    SRCS.binance = (SRCS.binance || 0) + 1; return { st, cs, mult: 1, src: 'binance' };
  } catch (e) {
    if (!GM) { GM = {}; try { for (const x of await j('https://api.gateio.ws/api/v4/futures/usdt/contracts')) GM[x.name] = +x.quanto_multiplier || 1; } catch (e2) {} }
    const g = b + '_USDT'; if (!GM[g]) throw new Error('바이낸스·Gate 모두 없음');
    const [st, cs] = await Promise.all([j(`https://api.gateio.ws/api/v4/futures/usdt/contract_stats?contract=${g}&interval=1h&limit=48`), j(`https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${g}&interval=1h&limit=48`)]);
    SRCS.gate = (SRCS.gate || 0) + 1; SRCS.why = e.message; return { st, cs, mult: GM[g], src: 'gate' }; } }
async function checkSignals(env, cfg, out, errs) {
  const S = cfg.sig; if (!S || !S.n) return;
  const P = { on: [1, 1, 1, 1, 1], c24: 3, oi: 8, fr: 0, cvd: 'both', ratio: 1.3, pos: 40, ...(S.P || {}) }, K = S.k || 3, hold = S.hold || 72;
  const t = await j('https://api.bybit.com/v5/market/tickers?category=linear');
  const top = t.result.list.filter(x => x.symbol.endsWith('USDT') && !isStable(x)).sort((a, b) => b.turnover24h - a.turnover24h).slice(0, Math.min(30, S.n));
  const per = 6, slices = Math.ceil(top.length / per), sl = env.SLICE != null ? env.SLICE : Math.floor(Date.now() / 60e3) % slices;
  const part = env.SLICE === 'all' ? top : top.slice(sl * per, sl * per + per);
  const NM = ['포지션 누적', '펀딩 음수', '체결 매수 우위', '숏 클러스터', '바닥권'];
  await Promise.all(part.map(async x => { try {
    const b = symBase(x.symbol), sc = symScale(x.symbol), p = +x.lastPrice;
    const d = { c24: +x.price24hPcnt * 100, fr: +x.fundingRate * 100 };
    const oiL = await j(`https://api.bybit.com/v5/market/open-interest?category=linear&symbol=${x.symbol}&intervalTime=1h&limit=50`).then(r => r.result?.list || []).catch(() => []);
    if (oiL.length >= 25) d.doi = (+oiL[0].openInterest / +oiL[24].openInterest - 1) * 100;
    const f = await flow(x.symbol, sc, b, oiL).catch(() => null);
    if (f && f.st.length > 4) { const s = f.st; let c = 0, c4 = 0; s.slice(-24).forEach((a, i, arr) => { const v = ((a.long_taker_size || 0) - (a.short_taker_size || 0)) * f.mult * (+a.mark_price || 0); c += v; if (i >= arr.length - 4) c4 += v; }); d.cvd = c; d.cvd4 = c4;
      if (f.cs.length) { const pg = p / sc, cs = f.cs.slice(-48), k = clusters(s.slice(-48), cs, pg); d.up = k.up; d.dn = k.dn; const H = Math.max(...cs.map(y => +y.h)), L = Math.min(...cs.map(y => +y.l)); d.pos = H > L ? (pg - L) / (H - L) : null; } }
    const { C, hits } = sigCond(d, P), key = 'sg:' + b, prev = env.STATE ? await env.STATE.get(key) : null, now = Date.now();
    const on = C.map((v, i) => v ? NM[i] : '').filter(Boolean).join(', ');
    if (!prev) {
      if (hits >= K) { out.push(`🚀 ${b} 급등 준비 ${hits}개 충족 (${on}) · ${fmt(p)} · 24h ${d.c24 >= 0 ? '+' : ''}${d.c24.toFixed(1)}% · OI ${d.doi != null ? (d.doi >= 0 ? '+' : '') + d.doi.toFixed(1) + '%' : '–'}`);
        logEv({ k: 'ready', b, s: x.symbol, p, n: hits, c: C.map(v => v ? 1 : 0).join(''), r24: r2(d.c24), doi: r2(d.doi), fr: d.fr == null ? null : Math.round(d.fr * 1e4) / 1e4, pos: r2(d.pos) });
        if (env.STATE) await env.STATE.put(key, JSON.stringify({ p, at: now, c4: d.cvd4 > 0 }), { expirationTtl: (hold + 24) * 3600 }); }
    } else { const v = JSON.parse(prev), r = (p / v.p - 1) * 100, hrs = (now - v.at) / 36e5, rs = `${r >= 0 ? '+' : ''}${r.toFixed(1)}%`;
      let why = null;
      if (hits < Math.max(1, K - 1)) why = `충족 ${hits}개로 줄어듦`; else if (S.inv !== false && v.c4 && d.cvd4 != null && d.cvd4 < 0) why = '4시간 CVD 마이너스 전환';
      if (why) { out.push(`⚠️ ${b} 신호 무효화: ${why} · 신호 뒤 ${rs} (${hrs.toFixed(0)}시간)`); logEv({ k: 'ready-end', b, s: x.symbol, p, why: 'inv', r: r2(r), h: r2(hrs) }); if (env.STATE) await env.STATE.delete(key); }
      else if (hrs >= hold) { out.push(`⏰ ${b} 신호 ${hold}시간 경과 · 신호 뒤 ${rs} · 정리 여부 확인`); logEv({ k: 'ready-end', b, s: x.symbol, p, why: 'hold', r: r2(r), h: r2(hrs) }); if (env.STATE) await env.STATE.delete(key); } }
  } catch (e) { errs.push(x.symbol + ' ' + e.message); } }));
}


/* ---- 가격 알림선: 사이트에서 /lines 로 올린 가격에 닿으면 한 번 알리고 지움 ---- */
/* 반등 후보: 연구에서 90일 연구에서는 우위가 있었지만 1년으로 늘리자 약해진 조합 (24시간 −5%↓ + 거래량 평소 3배↑ + 바이낸스 현물 매도 우위).
   15분에 한 번, 많이 빠진 코인 중 거래대금 큰 8개만 확인(요청 수 아끼기). 같은 코인은 3일에 한 번. CONFIG에 cand:false면 끔 */
/* ---- 시장 훑기 (2026-12-07): 워커가 유일한 감시자. 사이트 '오늘의 후보'와 같은 계산(setupCalc)으로 조합을 찾아 KV candlog에 적고,
   사이트는 /scan 으로 읽기만 함. 그래서 사이트를 안 열어도 기록이 쌓이고, 폰과 PC가 같은 기록을 보고, 브라우저가 시장 전체를 훑지 않아도 됨.
   무료 플랜은 한 번에 요청 50개까지라, 24시간 ±4% 넘게 움직인 코인을 매분 scanN개(기본 6)씩 돌아가며 봄. 같은 코인·같은 방향은 3일에 한 번만 적음.
   반등 후보는 텔레그램 알림도 보냄(cand:false면 끔). 거래량 급증(±5%, 3배↑)은 예전처럼 siglog에 적음(surge:false면 끔). scan:false면 전체 끔 ---- */
function setupCalc(K, S) { const n = K ? K.length : 0; if (n < 49) return null; const q = k => +k[7], tb = k => +k[10], c = k => +k[4], sum = a => a.reduce((x, y) => x + y, 0);
  const L = K.slice(-24), P = K.slice(-192, -24), v24 = sum(L.map(q)), vb = P.length >= 72 ? sum(P.map(q)) / (P.length / 24) : null, vr = vb > 0 ? v24 / vb : null;
  const p = c(K[n - 1]), r24 = p / c(K[n - 25]) - 1, fNet = sum(L.map(k => 2 * tb(k) - q(k))), fcv = v24 > 0 ? fNet / v24 : null;
  let sv = null, sNet = null, scv = null; if (S && S.length >= 20) { const SL = S.slice(-24); sv = sum(SL.map(q)); sNet = sum(SL.map(k => 2 * tb(k) - q(k))); scv = sv > 0 ? sNet / sv : null; }
  const spotSell = scv != null && scv <= -.02, spotBuy = scv != null && scv >= .02 && sNet > Math.max(0, fNet);
  let k = null; if (vr != null) { if (r24 <= -.05 && vr >= 3) k = spotSell ? 'bounce' : 'bounceW'; else if (r24 >= .05 && vr >= 5) k = spotBuy ? 'hotS' : 'hot'; }
  return { p, r24, vr, v24, fNet, fcv, sv, sNet, scv, spotSell, spotBuy, k, v1: q(K[n - 1]) }; }
/* 방금 봤는데 거래량이 평소 2배도 안 되던 코인은 30분 동안 건너뜀 (조합은 3배·5배부터라 그 사이 걸릴 가능성이 낮음). 워커가 메모리를 유지하는 동안만 통하는 임시 기억이라 KV를 쓰지 않음 */
const COLD = new Map();
async function checkScan(env, cfg, out) {
  if (cfg.scan === false) return null;
  const F = 'https://fapi.binance.com', now = Date.now(), min = Math.floor(now / 60e3);
  const TK = await j(F + '/fapi/v1/ticker/24hr');
  const pick = TK.filter(x => /USDT$/.test(x.symbol) && !/_/.test(x.symbol) && Math.abs(+x.priceChangePercent) >= 4 && +x.quoteVolume >= 5e5 && now - x.closeTime < 6 * 36e5 && !STABLE_RE.test(x.symbol.replace(/USDT$/, '')) && (env.SCAN_ALL || !(now - (COLD.get(x.symbol) || 0) < 30 * 60e3))).sort((a, b) => a.symbol < b.symbol ? -1 : 1);
  const N = Math.max(1, Math.min(12, +cfg.scanN || 6)), chunks = Math.max(1, Math.ceil(pick.length / N)), ci = env.SCAN_ALL ? 0 : min % chunks, part = env.SCAN_ALL ? pick : pick.slice(ci * N, ci * N + N);
  const found = [], news = [], live = !env.DRY && !!env.STATE;
  for (const x of part) { try {
    const sym = x.symbol, b = symBase(sym), up = +x.priceChangePercent > 0, fam = up ? 'H' : 'L', sk = 'sc:' + b + ':' + fam, gk = 'sg2:' + b + (up ? ':u' : ':d');
    if (live) { const [a, c] = await Promise.all([env.STATE.get('c:' + sk), env.STATE.get('c:' + gk)]); if (a && now - +a < 72 * 36e5 && c && now - +c < 24 * 36e5) continue; } /* 이미 적은 코인은 봉을 다시 받지 않음 */
    const K = await j(`${F}/fapi/v1/klines?symbol=${sym}&interval=1h&limit=200`); if (!Array.isArray(K) || K.length < 100) continue;
    let S = null; try { S = await j(`https://api.binance.com/api/v3/klines?symbol=${b}USDT&interval=1h&limit=30`); } catch (e) {} /* 현물 없는 코인 */
    const M = setupCalc(K, S); if (!M || M.vr == null) continue; if (M.vr < 2) COLD.set(sym, now); else COLD.delete(sym);
    if (Math.abs(M.r24) >= .05 && M.vr >= 3 && live && cfg.log !== false && cfg.surge !== false && await once(env, gk, 24 * 60))
      logEv({ k: up ? 'surge-up' : 'surge-dn', b, s: sym, p: M.p, r24: r2(M.r24 * 100), vr: r2(M.vr), cvd: r2(M.fcv == null ? null : M.fcv * 100), v24: Math.round(M.v24), v1r: r2(M.v24 > 0 ? M.v1 / (M.v24 / 24) : null) });
    if (!M.k) continue;
    const ld = fam === 'H' ? (M.spotBuy ? 'spot' : M.fcv != null && M.fcv >= .02 ? 'fut' : M.fcv != null && M.fcv < 0 ? 'futNeg' : 'mix') : undefined;
    const rec = { b, s: sym, k: M.k, t: now, p: M.p, ld, r24: r2(M.r24 * 100), vr: r2(M.vr), scv: r2(M.scv == null ? null : M.scv * 100), fcv: r2(M.fcv == null ? null : M.fcv * 100) };
    found.push(rec); if (!live || !(await once(env, sk, 72 * 60))) continue;
    news.push(rec);
    if (M.k === 'bounce' && cfg.cand !== false) { logEv({ k: 'bounce', b, s: sym, p: M.p, r24: rec.r24, vr: rec.vr, scv: rec.scv });
      out.push(`🟢 반등 후보 ${b}: 24시간 ${(M.r24 * 100).toFixed(1)}% · 거래량 평소의 ${M.vr.toFixed(1)}배 · 현물 순매수 ${(M.scv * 100).toFixed(1)}% (현물에서 던지는 중)\n과거 1년 265건 중 3일 뒤 오른 비율 55%, 거래당 +0.6%. 2026년 9~11월에만 잘 맞았고 타점 백테스트로는 거래당 −0.4%였어요 (연구 2026-12-07). 참고용이고 매수 권유가 아니에요.`); }
    if (M.k === 'hotS' && cfg.hot === true) out.push(`🔴 과열 (현물 주도) ${b}: 24시간 +${(M.r24 * 100).toFixed(1)}% · 거래량 평소의 ${M.vr.toFixed(1)}배\n과거 1년: 그 뒤 고점에서 10% 내려와 1시간 봉이 마감하면 숏, 손절 15%, 2일 보유로 735건 중 60%, 거래당 +1.3% (펀딩비 전). 지금 바로 숏은 +0.5%였어요. 권유가 아니에요.`);
  } catch (e) {} }
  if (live) { try {
    if (news.length) { const G = JSON.parse(await env.STATE.get('candlog') || '[]'); G.unshift(...news); await env.STATE.put('candlog', JSON.stringify(G.slice(0, 400))); }
    if (min % 15 === 0 || news.length) await env.STATE.put('scanhb', JSON.stringify({ t: now, n: pick.length, N, chunks })); /* 살아 있다는 표시: 사이트가 이게 오래되면 직접 훑음 */
  } catch (e) {} }
  return { n: pick.length, N, chunks, ci, found, news: news.length };
}
async function checkLines(env, cfg, out) {
  if (!env.STATE) return; const L = JSON.parse(await env.STATE.get('lines') || '[]'); if (!L.length) return;
  const t = await j('https://api.bybit.com/v5/market/tickers?category=linear'); const px = {};
  for (const x of t.result.list) { const b = symBase(x.symbol); const sc = symScale(x.symbol); if (x.symbol.endsWith('USDT') && px[b] == null) px[b] = { p: +x.lastPrice, sc }; }
  const keep = [];
  for (const l of L) { const q = px[l.sym]; if (!q) { keep.push(l); continue; } const p = q.p;
    const hit = l.dir === 'above' ? q.p >= l.price : q.p <= l.price;
    if (hit) out.push(`🎯 ${l.sym} ${l.dir === 'above' ? '상향 돌파' : '하향 이탈'} ${fmt(l.price)} · 지금 ${fmt(p)}${l.note ? ' · ' + l.note : ''}`); else keep.push(l); }
  if (keep.length !== L.length && !env.DRY) await env.STATE.put('lines', JSON.stringify(keep));
}
/* ---- 주간 리포트: 매주 월요일 오전 9시(한국)에 지난 7일 매매 요약 ---- */
async function checkWeekly(env, cfg, out) {
  if (!env.STATE || cfg.weekly === false) return; const now = new Date(Date.now() + 9 * 36e5);
  if (!env.FORCE_WEEKLY && !(now.getUTCDay() === 1 && now.getUTCHours() === 9 && now.getUTCMinutes() < 5)) return;
  const wk = now.toISOString().slice(0, 10); if (!env.FORCE_WEEKLY && !(await once(env, 'wk:' + wk, 60 * 24))) return;
  const T = JSON.parse(await env.STATE.get('journal') || '[]').filter(t => t.c >= Date.now() - 7 * 864e5);
  if (!T.length) { out.push('📒 주간 리포트: 지난 7일 동안 끝난 매매가 없어요.'); return; }
  const usd = T.every(t => t.u != null), v = t => usd ? t.u : t.p, sum = T.reduce((a, t) => a + v(t), 0), w = T.filter(t => v(t) > 0).length;
  const f = x => usd ? (x >= 0 ? '+$' : '−$') + Math.abs(x).toFixed(0) : (x >= 0 ? '+' : '') + x.toFixed(2) + '%';
  const by = k => { const m = {}; for (const t of T) for (const g of [].concat(t[k] || [])) { m[g] = m[g] || { n: 0, s: 0 }; m[g].n++; m[g].s += v(t); } return Object.entries(m); };
  const setups = by('s').sort((a, b) => b[1].s - a[1].s), mis = by('m').sort((a, b) => b[1].n - a[1].n);
  const lines = [`📒 주간 리포트 (지난 7일)`, `매매 ${T.length}건 · 승률 ${(w / T.length * 100).toFixed(0)}% · 손익 ${f(sum)}`];
  if (setups.length) lines.push(`가장 잘 된 셋업: ${setups[0][0] || '(없음)'} ${f(setups[0][1].s)}` + (setups.length > 1 ? ` · 가장 안 된 셋업: ${setups.at(-1)[0] || '(없음)'} ${f(setups.at(-1)[1].s)}` : ''));
  if (mis.length) lines.push(`가장 많이 한 실수: ${mis[0][0]} ${mis[0][1].n}번 (${f(mis[0][1].s)})`);
  const best = T.slice().sort((a, b) => v(b) - v(a))[0], worst = T.slice().sort((a, b) => v(a) - v(b))[0];
  lines.push(`최고 ${best.y} ${f(v(best))} · 최악 ${worst.y} ${f(v(worst))}`); out.push(lines.join('\n'));
}

/* ---- 체인 갭 (2026-12-08): 사이트 '체인 갭'에서 /gap 으로 올린 감시 목록을 2분마다 확인.
   두 체인 DEX 가격(DexScreener) + Symbiosis 호스트 체인 Octopool 직접 조회(교환비·coverage) + 풀 유동성 공급·회수 기록 + 거래소 체인별 입출금(10분마다).
   KV 쓰기는 10분에 한 번(gapst) + 알림 낼 때만. 사이트와 같은 계산 ---- */
const GHOST = ['https://symbiosis.calderachain.xyz/http', 'https://mainnet-replica.symbiosis.finance'];
async function ghrpc(batch) { let err;
  for (const u of GHOST) { try { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', ...UA }, body: JSON.stringify(batch.map(([m, p], i) => ({ jsonrpc: '2.0', id: i, method: m, params: p }))) });
      if (!r.ok) throw new Error('HTTP ' + r.status); let d = await r.json(); if (!Array.isArray(d)) d = [d]; const o = []; for (const x of d) o[x.id] = x;
      return batch.map((_, i) => o[i] && !o[i].error ? { r: o[i].result } : { e: o[i]?.error?.message || '응답 없음' }); } catch (e) { err = e; } }
  throw new Error('Symbiosis RPC ' + (err?.message || '')); }
const gw = n => BigInt(n).toString(16).padStart(64, '0');
const gwords = h => { h = (h || '0x').slice(2); const o = []; for (let i = 0; i < h.length; i += 64) o.push(BigInt('0x' + (h.slice(i, i + 64) || '0'))); return o; };
const graw = (x, d) => BigInt(Math.round(x * 1e6)) * 10n ** BigInt(d) / 1000000n;
const GDS = { 56: 'bsc', 85918: 'ton', 1: 'ethereum', 8453: 'base', 42161: 'arbitrum', 137: 'polygon', 43114: 'avalanche', 10: 'optimism', 728126428: 'tron', 5426: 'solana' };
const GN = { 56: 'BSC', 85918: 'TON', 1: 'ETH', 8453: 'Base', 42161: 'Arbitrum', 137: 'Polygon', 43114: 'Avalanche', 10: 'Optimism', 728126428: 'Tron', 5426: 'Solana' };
const GT = { dep: '0xf5dd9317b9e63ac316ce44acc85f670b54b339cfa3e9076e1dd55065b922314b', wd: '0xfb80d861da582b723be2d19507ce3e03851820c464abea89156ec77e089b1ad9', fill: '0x4941e18a2bcbb0f9fa0081238f26793a8ad8c202b913ae8bf5f7e523f68ff137', st: '0x409295ac74e8693e50d9c1104ed31735b01ce0bbb0772e2fc4392180993c8a94', pause: '0x62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258' };
async function gdex(c, addr, sym) { const d = await j(`https://api.dexscreener.com/tokens/v1/${GDS[c]}/${addr}`); const A = String(addr).toLowerCase();
  const L = (Array.isArray(d) ? d : d.pairs || []).filter(p => p.chainId === GDS[c] && (String(p.baseToken?.address).toLowerCase() === A || p.baseToken?.symbol?.toUpperCase() === sym) && +p.priceUsd > 0).sort((x, y) => (y.liquidity?.usd || 0) - (x.liquidity?.usd || 0));
  if (!L.length) throw new Error(GN[c] + ' DEX 가격 없음'); return +L[0].priceUsd; }
async function gcex(sym) { const o = {};
  await Promise.all([
    j(`https://api.gateio.ws/api/v4/spot/currencies/${sym}`).then(d => { for (const c of d.chains || []) o['게이트 ' + c.name] = (c.deposit_disabled ? 0 : 1) + '' + (c.withdraw_disabled ? 0 : 1); }).catch(() => {}),
    j(`https://api.bithumb.com/public/assetsstatus/multichain/${sym}`).then(d => { for (const c of [].concat(d.data || [])) o['빗썸 ' + c.net_type] = (c.deposit_status == 1 ? 1 : 0) + '' + (c.withdrawal_status == 1 ? 1 : 0); }).catch(() => {}),
    j(`https://api.kucoin.com/api/v3/currencies/${sym}`).then(d => { for (const c of d.data?.chains || []) o['쿠코인 ' + c.chainName] = (c.isDepositEnabled ? 1 : 0) + '' + (c.isWithdrawEnabled ? 1 : 0); }).catch(() => {})]);
  return o; }
async function checkGap(env, cfg, out, errs) {
  if (!env.STATE || cfg.gap === false) return; const min = Math.floor(Date.now() / 60e3); if (!env.FORCE_GAP && min % 2) return;
  const L = JSON.parse(await env.STATE.get('gap') || '[]'); if (!L.length) return;
  const ST = JSON.parse(await env.STATE.get('gapst') || '{}'); let dirty = min % 10 === 0;
  for (const it of L.slice(0, 4)) { try {
    const th = { arb: 2, conv: 3, win: 30, cov: 10, ...(it.th || {}) }, A = GN[it.A.c] || it.A.c, B = GN[it.B.c] || it.B.c, st = ST[it.id] = ST[it.id] || { h: [] };
    const [pa, pb] = await Promise.all([gdex(it.A.c, it.A.addr, it.sym), gdex(it.B.c, it.B.addr, it.sym)]);
    const r = { t: Date.now(), simple: (pb / pa - 1) * 100 };
    if (it.pool) { const P = it.pool, size = +it.size || 1000;
      const call = (to, data) => ['eth_call', [{ to, data }, 'latest']];
      const a = await ghrpc([call(P.addr, '0x9eeb6a22' + gw(P.ia)), call(P.addr, '0x9eeb6a22' + gw(P.ib)), ['eth_blockNumber', []]]);
      if (a[0].e || a[1].e) throw new Error('풀 읽기 ' + (a[0].e || a[1].e));
      const [xa, xb] = [gwords(a[0].r), gwords(a[1].r)], da = Number(xa[4]), db = Number(xb[4]), head = parseInt(a[2].r, 16);
      r.ca = xa[1] > 0n ? Number(xa[0] * 1000000n / xa[1]) / 1e6 : null; r.cb = xb[1] > 0n ? Number(xb[0] * 1000000n / xb[1]) / 1e6 : null;
      const q = await ghrpc([call(P.oracle, '0xa3602bee' + gw(P.ia) + gw(P.ib) + gw(graw(size, da))), call(P.oracle, '0xa3602bee' + gw(P.ib) + gw(P.ia) + gw(graw(size, db)))]);
      if (!q[0].e) r.eab = (Number(gwords(q[0].r)[0]) / 10 ** db / size * pb / pa - 1) * 100;
      if (!q[1].e) r.eba = (Number(gwords(q[1].r)[0]) / 10 ** da / size * pa / pb - 1) * 100;
      if ((q[0].e || q[1].e) && await once(env, 'gq:' + it.id, 60)) out.push(`⛔ ${it.sym} 브릿지 견적 실패 (${q[0].e ? A + '→' + B : B + '→' + A}): 풀 잔고 부족이거나 정지`);
      /* 유동성 공급·회수 기록 */
      const from = st.blk ? st.blk + 1 : head - 2000;
      if (head >= from) { const [lg] = await ghrpc([['eth_getLogs', [{ address: P.addr, topics: [[GT.dep, GT.wd, GT.fill, GT.st, GT.pause]], fromBlock: '0x' + from.toString(16), toBlock: '0x' + head.toString(16) }]]]);
        if (!lg.e) { const sa = P.sa.toLowerCase(), side = t => '0x' + t.slice(26).toLowerCase() === sa ? A : B, W = new Map((it.wallets || []).map(w => [w.addr.toLowerCase(), w.label || w.addr.slice(0, 8)]));
          for (const l of lg.r) { const t0 = l.topics[0], w = gwords(l.data);
            let m = null; if (t0 === GT.dep || t0 === GT.wd) { const who = '0x' + l.topics[1].slice(26).toLowerCase(), sd = side(l.topics[2]); m = `${t0 === GT.dep ? '💧 공급' : '🩸 회수'} ${it.sym} 브릿지 풀 ${sd} 쪽 ${fmt(Number(w[0]) / 10 ** (sd === A ? da : db))}개 · ${W.get(who) || who.slice(0, 8)}`; }
            else if (t0 === GT.fill) { const sd = side(l.topics[1]); m = `💧 FillPool ${it.sym} ${sd} 쪽 ${fmt(Number(w[0]) / 10 ** (sd === A ? da : db))}개`; }
            else if (t0 === GT.st) m = `⚙️ ${it.sym} 브릿지 ${side(l.topics[1])} 쪽 자산 ${BigInt(l.topics[2]) ? '켜짐' : '꺼짐'}`; else m = `⏸ ${it.sym} 브릿지 풀 일시 정지`;
            if (m && await once(env, 'gl:' + l.transactionHash + l.logIndex, 7 * 24 * 60)) out.push(m); }
          if (st.blk !== head) { st.blk = head; dirty = true; } } } }
    /* 차익·수렴·coverage */
    const best = Math.max(r.eab ?? -1e9, r.eba ?? -1e9), ab = (r.eab ?? -1e9) >= (r.eba ?? -1e9);
    if (best >= th.arb && await once(env, 'ga:' + it.id + (ab ? 'ab' : 'ba'), 15)) out.push(`🌉 ${it.sym} 브릿지 차익 ${ab ? A + '→' + B : B + '→' + A} 실효 ${best >= 0 ? '+' : ''}${best.toFixed(2)}% · 단순 갭 ${r.simple >= 0 ? '+' : ''}${r.simple.toFixed(2)}% (${A} $${fmt(pa)} / ${B} $${fmt(pb)})`);
    const dir = r.simple >= 0 ? 'ab' : 'ba', ed = dir === 'ab' ? r.eab : r.eba; if (ed != null) r.wedge = Math.abs(r.simple) - ed; r.dir = dir;
    const old = st.h.filter(x => x.t >= Date.now() - th.win * 60e3);
    if (r.wedge != null && Math.abs(r.simple) >= 1) { const o = old.filter(x => x.dir === dir && x.wedge != null); if (o.length) { const mx = Math.max(...o.map(x => x.wedge));
        if (mx - r.wedge >= th.conv && await once(env, 'gc:' + it.id, th.win)) out.push(`🎯 ${it.sym} 단순·실효 갭 수렴: 차이 ${mx.toFixed(1)}%p → ${r.wedge.toFixed(1)}%p · 실효 ${ed >= 0 ? '+' : ''}${ed.toFixed(2)}% (${dir === 'ab' ? A + '→' + B : B + '→' + A})`); } }
    for (const [k, lab] of [['ca', A], ['cb', B]]) { const o = old.find(x => x[k] != null); if (r[k] != null && o && o[k] > 0 && Math.abs(r[k] / o[k] - 1) * 100 >= th.cov && await once(env, 'gv:' + it.id + k, th.win))
      out.push(`📊 ${it.sym} ${lab} 쪽 coverage ${o[k].toFixed(3)} → ${r[k].toFixed(3)}`); }
    if (min % 10 === 0 || env.FORCE_GAP) { st.h.push({ t: r.t, wedge: r.wedge, dir, ca: r.ca, cb: r.cb }); st.h = st.h.filter(x => x.t >= Date.now() - 3 * 36e5); }
    /* 거래소 체인별 입출금 (10분마다) */
    if (min % 10 === 0 || env.FORCE_GAP) { const c = await gcex(it.sym), p = st.cex || null;
      if (p) for (const [k, v] of Object.entries(c)) if (p[k] && p[k] !== v) out.push(`🏦 ${it.sym} ${k} 입금 ${v[0] === '1' ? '열림' : '막힘'} · 출금 ${v[1] === '1' ? '열림' : '막힘'} (바뀜)`);
      st.cex = c; dirty = true; }
  } catch (e) { errs.push('gap ' + it.sym + ' ' + e.message); } }
  if (dirty && !env.DRY) await env.STATE.put('gapst', JSON.stringify(ST));
}

async function run(env) {
  const cfg = typeof env.CONFIG === 'object' ? env.CONFIG : JSON.parse(env.CONFIG || '{}'); const out = [], errs = []; SRCS = {};
  EVQ = [];
  let scan = null;
  for (const f of [checkPrice, checkKimp, checkWallets, checkSignals, checkLines, checkWeekly, checkGap]) { try { await f(env, cfg, out, errs); } catch (e) { errs.push(e.message); } }
  try { scan = await checkScan(env, cfg, out); } catch (e) { errs.push('scan ' + e.message); }
  const ev = EVQ.slice(); let logged = 0; try { logged = await flushLog(env, cfg); } catch (e) { errs.push('siglog ' + e.message); }
  if (out.length && !env.DRY) await tg(env, cfg, out.join('\n'));
  return { count: out.length, sent: out.length > 0 && !env.DRY, out, errs, src: SRCS, logged, ev, scan };
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type,x-key' };
const txt = (s, status = 200) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } });
const jsn = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });
export default {
  run, // 사이트의 '폰 알림' 페이지가 미리보기에 씀
  async scheduled(ev, env, ctx) { ctx.waitUntil(run(env)); },
  async fetch(req, env) {
    const u = new URL(req.url); const cfg = JSON.parse(env.CONFIG || '{}');
    try {
      if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
      /* 사이트에서 쓰는 저장 API: 비밀값 SITE_KEY 가 맞아야 함 */
      if (u.pathname === '/lines' || u.pathname === '/journal' || u.pathname === '/gap') {
        if (!env.SITE_KEY || req.headers.get('x-key') !== env.SITE_KEY) return jsn({ error: 'SITE_KEY가 맞지 않아요' }, 401);
        if (!env.STATE) return jsn({ error: 'KV(STATE)가 연결되지 않았어요' }, 500);
        const k = u.pathname.slice(1);
        if (req.method === 'POST') { const b = await req.json(); if (!Array.isArray(b)) return jsn({ error: '배열이어야 해요' }, 400); await env.STATE.put(k, JSON.stringify(b.slice(0, 500))); return jsn({ ok: true, n: b.length }); }
        return jsn(JSON.parse(await env.STATE.get(k) || '[]'));
      }
      if (u.pathname === '/candlog') { /* 읽기 전용: 워커가 남긴 반등 후보 기록 */
        if (!env.SITE_KEY || req.headers.get('x-key') !== env.SITE_KEY) return jsn({ error: 'SITE_KEY가 맞지 않아요' }, 401);
        return jsn(env.STATE ? JSON.parse(await env.STATE.get('candlog') || '[]') : []);
      }
      if (u.pathname === '/scan') { /* 읽기 전용: 시장 훑기 상태(hb)와 조합 기록. 사이트 '오늘의 후보'가 이걸 읽음 */
        if (!env.SITE_KEY || req.headers.get('x-key') !== env.SITE_KEY) return jsn({ error: 'SITE_KEY가 맞지 않아요' }, 401);
        if (!env.STATE) return jsn({ error: 'KV(STATE)가 연결되지 않았어요' }, 500);
        const [hb, lg] = await Promise.all([env.STATE.get('scanhb'), env.STATE.get('candlog')]);
        return jsn({ v: 2, hb: hb ? JSON.parse(hb) : null, log: JSON.parse(lg || '[]') });
      }
      if (u.pathname === '/siglog') { /* 읽기 전용: 워커가 남긴 신호 기록. ?since=밀리초 를 붙이면 그 뒤 것만. 새 것부터 최대 3,000건 */
        if (!env.SITE_KEY || req.headers.get('x-key') !== env.SITE_KEY) return jsn({ error: 'SITE_KEY가 맞지 않아요' }, 401);
        const since = +u.searchParams.get('since') || 0, L = env.STATE ? JSON.parse(await env.STATE.get('siglog') || '[]') : [];
        return jsn(since ? L.filter(e => e.t > since) : L);
      }
      if (u.pathname === '/weekly') { const out = []; await checkWeekly({ ...env, FORCE_WEEKLY: true }, cfg, out); if (out.length) await tg(env, cfg, out.join('\n')); return txt(out.join('\n') || '보낼 내용이 없어요'); }
      if (u.pathname === '/test') { await tg(env, cfg, '✅ 온체인 데스크 알림 연결됐어요.'); return txt('텔레그램으로 테스트 메시지를 보냈어요.'); }
      if (u.pathname === '/run') return new Response(JSON.stringify(await run(env), null, 1), { headers: { 'content-type': 'application/json; charset=utf-8' } });
      return txt('온체인 데스크 알림 워커. /test = 테스트 메시지, /run = 지금 한 번 확인');
    } catch (e) { return txt('오류: ' + e.message, 500); }
  }
};
