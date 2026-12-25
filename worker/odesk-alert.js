/* 온체인 데스크 폰 알림 워커 (Cloudflare Workers, 무료 플랜)
   - 1분마다(cron) 시세·펀딩비·김프·지갑·급등 준비 신호·투매 반등(A+)·업비트와 빗썸 원화 상장을 확인해서 조건이 맞으면 텔레그램으로 보냄
   - 필요한 설정 (Cloudflare 대시보드 → 워커 → Settings)
     · Secret   TG_TOKEN : 텔레그램 봇 토큰 (BotFather에서 받음)
     · Variable CONFIG   : (v5부터는 없어도 돼요) 사이트 '폰 알림'에서 저장하면 KV에 들어가고 그걸 먼저 써요
     · KV 바인딩 STATE   : 아무 KV 네임스페이스 (같은 알림 반복 방지·알림선·일지 요약 저장)
     · Secret   SITE_KEY : 아무 긴 문자열. 사이트가 워커를 부를 때 쓰는 비밀번호 (x-key 헤더)
     · Trigger  Cron     : * * * * *
   - 주소 /health 만 비밀번호 없이 열림 (있음/없음만 보여 줌). 테스트 메시지는 사이트 '폰 알림'의 단추로 보냄 */
const UA = typeof document === 'undefined' ? { 'user-agent': 'odesk-alert/1.0' } : {}; // 브라우저 미리보기에선 헤더 생략
let REQN = 0; /* 이번 실행에서 쓴 바깥 요청 수. 시장 훑기에 몇 개나 쓸 수 있는지 볼 때 씀 (무료 플랜은 실행당 50개) */
async function j(u, n = 0, raw = 0) { REQN++; const r = await fetch(u, { headers: UA });
  if (r.status === 429 && n < 2) { await new Promise(f => setTimeout(f, 1500 * (n + 1))); return j(u, n + 1, raw); } /* 업비트 초당 제한: 잠깐 쉬고 다시 */ if (!r.ok) throw new Error(u.split('?')[0] + ' HTTP ' + r.status); return raw ? r.text() : r.json(); }
/* 세 자리마다 쉼표. toLocaleString은 처음 부를 때 CPU를 수십 ms까지 써서 (무료 플랜은 한 번에 10ms) 쓰지 않음 */
const comma = v => String(Math.round(v)).replace(/\B(?=(\d{3})+$)/g, ',');
const fmt = n => { const a = Math.abs(n); return a >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (n / 1e6).toFixed(2) + 'M' : a >= 1e3 ? (n / 1e3).toFixed(1) + 'K' : a >= 1 ? n.toFixed(2) : n.toPrecision(4); };

/* CONFIG는 Text(JSON 문자열)로 넣지만 JSON 종류로 넣어도 읽어요. 형식이 틀리면 _bad에 이유를 남김 */
function cfgOf(env) { try { return env.CONFIG && typeof env.CONFIG === 'object' ? env.CONFIG : JSON.parse(env.CONFIG || '{}'); } catch (e) { return { _bad: e.message }; } }
/* v5: 사이트 '폰 알림'에서 저장한 설정(KV 'cfg')이 있으면 그걸 쓰고, 없으면 Cloudflare 변수 CONFIG. _src = 'site' | 'cloudflare' | '' */
async function loadCfg(env) {
  if (env.STATE && !env.DRY) { try { const v = await env.STATE.get('cfg'); if (v) { const o = JSON.parse(v); if (o && typeof o === 'object') return { ...o, _src: 'site' }; } } catch (e) {} }
  const c = cfgOf(env); return { ...c, _src: env.CONFIG == null || env.CONFIG === '' ? '' : 'cloudflare' };
}
const WORKER_V = 16; /* 16: 알림에 코인과 신호 화면을 여는 단추를 달고, 급등 준비는 소리 없이 따로 보내고, 정한 시간에는 소리 없이 보냄(cfg.night). 15: 사이트가 폰 알림과 같은 신호를 같은 값으로 보여 주게 진행 중인 신호와 결과를 내줌(/open), 알림선을 기기끼리 합침. 14: 급등 되돌림(조용하던 코인이 한 시간에 크게 오르며 거래가 터진 뒤의 숏 후보) 알림. 13: 사이트의 자동 백업(/backup)을 보관. 12: /test·/run·/weekly도 SITE_KEY가 있어야 열림. 11: 상장 되돌림 숏이 낸 펀딩비가 6%를 넘으면 24시간이 안 됐어도 정리하라고 알림. 10: 빗썸 원화 상장도 봄, 상장 되돌림 손절을 6시간 고점에서 1시간 고점으로, 바이낸스 선물이 없는 코인의 상장은 뺌. 9: Bybit에서 이름이 다른 코인 7개 추가, 알림선을 화면에 보이던 계약 단위로 비교. 8: 바이낸스가 Cloudflare를 막아서 시세를 MEXC·Bybit·쿠코인에서 받음, 알림을 먼저 보내고 기록은 나중에. 7: 업비트 원화 상장 되돌림 알림, 투매 반등에 '평소 변동의 2배' 기준. 6: 투매 반등 A+ 알림과 24시간 뒤 결과 */
/* ---- 보낼 메시지로 묶기 (v16) ----
   알림(out)의 한 칸은 글이거나 { t 글, k 종류, b 코인(여럿이면 배열), p 신호를 보는 화면, h 그 화면에서 열 코인 }
   · 종류마다 메시지 하나: 'go' 지금 할 일이 있는 매매 신호, '' 그 밖의 알림, 'ref' 지켜볼 코인(급등 준비). ref는 늘 소리 없이
   · 글 아래 단추: 코인마다 '한눈에' 화면, 그 아랫줄에 신호를 보는 화면. 주소는 사이트가 설정과 함께 올린 cfg.site, 없으면 SITE_URL
   · cfg.night = [몇 시부터, 몇 시까지] (한국 시각)이면 그동안은 모두 소리 없이. cfg.nightGo면 매매 신호는 그때도 소리 나게 ---- */
const SITE_URL = 'https://wuho94551-cloud.github.io/onchain-dash/', PG = { home: ['사이트 열기', ''], os: ['과매도 반등', 'os.html'], listing: ['상장 되돌림', 'listing.html'], burst: ['급등 되돌림', 'burst.html'], kimp: ['김프', 'kimp.html'], wallet: ['지갑', 'wallet.html'], journal: ['매매 일지', 'journal.html'], gap: ['체인 갭', 'gap.html'], cex: ['갭 찾기', 'gapfind.html#cex'] };
const isNight = (cfg, t = Date.now()) => { const [a, b] = Array.isArray(cfg.night) ? cfg.night.map(Number) : [], h = Math.floor(t / 36e5 + 9) % 24; return a < b ? h >= a && h < b : a > b && (h >= a || h < b); };
function pack(out, cfg) { const M = [], A = out.map(x => x.t ? x : { t: String(x) }), base = /^https:\/\/[^\s#?]+\/$/.test(cfg.site) ? cfg.site : SITE_URL, night = isNight(cfg);
  for (const k of ['go', '', 'ref']) { const L = A.filter(x => (x.k || '') === k); if (!L.length) continue;
    const C = [...new Set(L.flatMap(x => x.b || []))].slice(0, 9).map(b => ({ text: b + ' 보기', url: base + 'view.html#' + encodeURIComponent(b) })), P = new Map(L.filter(x => PG[x.p]).map(x => [x.p, { text: PG[x.p][0], url: base + PG[x.p][1] + (x.h ? '#' + encodeURIComponent(x.h) : '') }]));
    const btn = []; while (C.length) btn.push(C.splice(0, 3)); if (P.size) btn.push([...P.values()].slice(0, 3));
    M.push({ t: (k === 'ref' ? '👀 지켜볼 코인: 급등 준비 (매매 신호가 아니에요. 과거 14번은 평균 −0.6%)\n' : '') + L.map(x => x.t).join('\n'), quiet: k === 'ref' || (night && !(k === 'go' && cfg.nightGo)), btn }); }
  return M; }
/* 텔레그램으로 보냄. M = pack()이 묶은 메시지들, room = 이번에 쓸 수 있는 요청 수 (무료 플랜은 실행당 50개) */
async function tg(env, cfg, M, room = 12) {
  if (!env.TG_TOKEN) throw new Error('봇 토큰(TG_TOKEN)이 없어요');
  if (!cfg.chat) throw new Error(cfg._bad ? 'CONFIG를 읽을 수 없어요 (JSON 형식 오류)' : 'CONFIG에 chat id가 없어요');
  /* 텔레그램은 한 메시지에 4,096자까지라, 길면 줄 단위로 나눠 보냄 (많아야 4개). 단추는 마지막 것에 */
  const L = []; let err = null; for (const m of M) { const P = ['']; for (const l of m.t.split('\n')) { if (P.at(-1) && P.at(-1).length + l.length > 3900) P.push(''); P[P.length - 1] += (P.at(-1) ? '\n' : '') + l.slice(0, 3900); }
    P.slice(0, 4).forEach((text, i, a) => L.push({ chat_id: cfg.chat, text, disable_web_page_preview: true, ...(m.quiet && { disable_notification: true }), ...(i === a.length - 1 && m.btn.length && { reply_markup: { inline_keyboard: m.btn } }) })); }
  /* 하나를 못 보내도 나머지는 보냄 */
  for (let i = 0; i < L.length; i++) for (let n = 0; ; n++) { let r = null, why = ''; REQN++; room--;
    try { r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(L[i]) });
      if (r.ok) break; why = 'telegram HTTP ' + r.status + ' ' + (await r.text()).slice(0, 200); } catch (e) { why = 'telegram ' + e.message; }
    /* 단추를 받아 주지 않으면 단추 없이 다시. 잠깐 끊긴 것(연결 실패·5xx·요청 제한)이면 두 번까지 다시 보냄. 같은 알림은 다시 만들지 않으니 여기서 놓치면 사라짐. 뒤에 보낼 메시지 몫의 요청은 남겨 둠 */
    const bad = r && r.status === 400 && L[i].reply_markup; if (bad) delete L[i].reply_markup;
    if (n >= 2 || room < L.length - i || (r && !bad && r.status < 500 && r.status !== 429)) { err = err || new Error(why); break; } if (!bad) await nap(2000 * (n + 1)); }
  if (err) throw err;
}
/* 같은 키는 coolMin 분 안에 한 번만 */
async function once(env, key, coolMin) {
  if (!env.STATE) return true;
  const v = await env.STATE.get('c:' + key);
  if (v && Date.now() - +v < coolMin * 60e3) return false;
  await env.STATE.put('c:' + key, String(Date.now()), { expirationTtl: Math.max(60, coolMin * 120) });
  return true;
}

/* ---- 시세 받는 곳 (v8, 2026-12-22) ----
   바이낸스는 Cloudflare에서 보낸 요청을 어느 나라 서버에서든 거절해서(HTTP 403), 워커는 같은 계산을 다른 거래소 선물 값으로 함. 사이트(브라우저)에서는 전처럼 바이낸스에서 바로 받음
   · 투매 반등은 MEXC → Bybit → 쿠코인 순서. 2026-02·11·12월 투매를 MEXC 값으로 다시 계산하면 A+ 26개 가운데 24개가 같은 봉에서 나왔음 (종가 차이 0.1% 안팎)
   · 상장 되돌림은 Bybit → MEXC 순서. 2026년 상장 38건에서 손절 폭을 Bybit 값으로 정하면 바이낸스로 정한 것과 결과가 같았고(+0.31R), MEXC는 긴 꼬리가 더 잦아 조금 낮았음(+0.29R)
   · Bybit는 미국에 있는 서버만 막음. 1분마다 도는 실행은 절반쯤이 미국 서버라서, 그런 분에는 다음 거래소로 넘어가거나 쉼
   · 거절한 곳은 그 실행에서 다시 묻지 않고, 처음 한 번이 통한 뒤에만 여러 개를 한꺼번에 보냄 (무료 플랜은 실행당 요청 50개)
   · 봉은 어디서 받든 같은 모양으로 바꿈 (cols·candles). 세 곳 모두 시장가 매수 금액은 주지 않아서 워커는 CVD와 현물 순매수를 못 셈
   · 전체 시세(600~700KB)는 실행마다 한 번만 받고, JSON으로 다 풀지 않고 코인별 조각으로 잘라 필요한 값만 읽음 (무료 플랜은 실행당 CPU 10ms. 다 풀면 그 절반을 씀) ---- */
const SITE = () => typeof document !== 'undefined' || !!globalThis.OD_SITE; /* 사이트(브라우저)에서 돌고 있나. OD_SITE는 시험용 */
const nap = ms => new Promise(f => setTimeout(f, ms));
const FAPI = 'https://fapi.binance.com', MXU = 'https://contract.mexc.com/api/v1/contract', BYU = 'https://api.bybit.com/v5/market', KCU = 'https://api-futures.kucoin.com/api/v1';
const XN = { mexc: 'MEXC', bybit: 'Bybit', kucoin: '쿠코인' };
/* 바이낸스 코인 무기한 선물 515개 (2026-12-22). 워커는 바이낸스 목록을 못 받아서 적어 둠. 최근 넉 달에 6개 늘었을 만큼 천천히 바뀌고, 그 뒤에 생긴 코인은 투매 때 Bybit 목록에서 채움(newCoins) */
const BNC = `BTC ETH BCH XRP LTC TRX ETC LINK XLM ADA XMR DASH ZEC XTZ BNB ATOM ONT IOTA BAT VET NEO QTUM IOST THETA ALGO ZIL KNC ZRX COMP DOGE KAVA BAND RLC SNX DOT YFI CRV TRB RUNE SUSHI EGLD SOL UNI AVAX ENJ KSM NEAR AAVE FIL RSR BEL AXS ZEN SKL GRT 1INCH CHZ SAND ANKR RVN SFP COTI CHR MANA ALICE HBAR ONE CELR HOT MTL OGN 1000SHIB GTC IOTX C98 MASK DYDX 1000XEC GALA CELO AR ARPA CTSI LPT ENS PEOPLE ROSE DUSK FLOW IMX API3 GMT APE WOO JASMY OP INJ SPELL 1000LUNC LUNA2 LDO ICP APT QNT FET MAGIC T MINA ASTR GMX CFX STX ACH SSV CKB LQTY USDC ID ARB JOE TLM XVS BLUR EDU SUI 1000PEPE 1000FLOKI UMA NMR MAV XVG WLD PENDLE ARKM AGLD YGG DODOX BNT SEI CYBER ARK BICO BIGTIME WAXP BSV RIF POLYX GAS POWR TIA CAKE MEME TWT ORDI STEEM ILV KAS BEAMX 1000BONK PYTH SUPER USTC ONG ETHW JTO 1000SATS AUCTION 1000RATS ACE XAI WIF MANTA ONDO LSK ALT JUP ZETA RONIN DYM PIXEL STRK GLM PORTAL AXL METIS AEVO BOME ETHFI ENA W TNSR SAGA TAO REZ BB NOT TURBO IO ZK MEW LISTA ZRO RENDER BANANA RARE G SYN BRETT POPCAT SUN DOGS FLUX RPL POL 1MBABYDOGE NEIRO FIDA CATI HMSTR EIGEN DIA 1000CAT SCR GOAT MOODENG SAFE SANTOS COW CETUS 1000000MOG GRASS DRIFT ACT BAN AKT 1000CHEEMS THE MORPHO CHILLGUY KAIA AERO ORCA MOVE RAYSOL KOMA VIRTUAL SPX ME AVA MOCA VANA PENGU LUMIA USUAL AIXBT FARTCOIN KMNO CGPT HIVE DEXE
PHA GRIFFAIN ZEREBRO BIO COOKIE ALCH SWARMS SONIC PROM S SOLV ARC AVAAI TRUMP MELANIA VTHO ANIME PIPPIN VVV BERA TST LAYER GPS SHELL KAITO RED BMT MUBARAK FORM TUT BROCCOLI714 BROCCOLIF3B SIREN BANANAS31 BR PLUME NIL PARTI JELLYJELLY MAVIA PAXG WAL GUN ATH BABY STO FHE KERNEL WCT INIT BANK DEEP HYPER JST SIGN PUNDIX CTK AIOT DOLO HAEDAL SXT ASR ALPINE B2 SYRUP DOOD OG SKYAI NXPC CVC AGT AWE B SOON HUMA A SOPH MERL HYPE LA HOME RESOLV TAIKO SQD SPK MYX F NEWT H SAHARA ICNT BULLA IDOL M PUMP CROSS AIN C VELVET TAC ERA TA CVX SLP ZORA TAG ESPORTS TREE PLAY NAORIS TOWNS PROVE IN CARV AIO XNY USELESS SAPIEN XPL WLFI SOMI BAS BTR HEMI LINEA Q ARIA TAKE OPEN FLOCK SKY AVNT HOLO XPIN UB ZKC TOSHI STBL 0G BARD ASTER TRADOOR BLESS FLUID COAI HANA MIRA AKE ORDER LIGHT XAN FF EDEN NOM TRUTH 2Z EVAA KGEN 4 GIGGLE MON YB MET EUL ENSO CLO RECALL ZBT LAB RIVER 币安人生 BLUAI TURTLE APR ON KITE AT CC MMT TRUST UAI FOLKS STABLE JCT ALLO CLANKER BEAT PIEVERSE SENT IRYS POWER WET NIGHT US CYS RAVE ZKP LIT BREV COLLECT MAGMA ZAMA FOGO FRAX SPORTFUN AIA ACU 我踏马来了 ELSA SKR SPACE FIGHT BIRB GWEI MEGA INX TRIA ESP AZTEC OPN ROBO KAT MANTRA 龙虾 CFG EDGE BSB XAUT BASED PRL GENIUS CHIP OPG AIGENSYN BILL PHAROS STAR CTR SLX ZEST BTW RE ARX O CAP GRAM DATAIP GRVT DOS 牛来 MARSCOIN PONS 哈基米 CT PREDICT`.split(/\s+/), BNC_AT = Date.UTC(2026, 11, 22);
/* 거래소마다 이름이 다른 코인 (2026-12-23, 바이낸스 목록 515개의 가격을 대조해 확인). ''는 이름만 같은 다른 종목 */
const XA = {
  mexc: { BONK: '1000BONK', RATS: '1000RATS', MOG: '1000000MOG', BABYDOGE: '1000000BABYDOGE', ARC: 'ARCSOL', BROCCOLI714: 'BROCCOLI', DATAIP: 'DATA', DODOX: 'DODO', FIL: 'FILECOIN', LUNA2: 'LUNANEW', MON: 'MONAD', NEIRO: 'NEIROCTO', OPEN: 'OPENLEDGER', PUMP: 'PUMPFUN', RAYSOL: 'RAY', SOON: 'SOONNETWORK', TRUMP: 'TRUMPOFFICIAL', ZK: 'ZKSYNC', 哈基米: 'HAJIMI', 币安人生: 'BIANRENSHENG', 我踏马来了: 'WOTAMALAILE', 牛来: 'NIULAI', 龙虾: 'LONGXIA' },
  bybit: { SATS: '10000SATS', SHIB: 'SHIB1000', BABYDOGE: '1000000BABYDOGE', BROCCOLI714: 'BROCCOLI', BEAMX: 'BEAM', DATAIP: 'DATA', LAYER: 'SOLAYER', NEIRO: '1000NEIROCTO', ON: 'OROCHI', PLAY: 'PLAYSOUT', PUMP: 'PUMPFUN', RAYSOL: 'RAYDIUM', SKYAI: 'SKYAI1', TAG: '1000TAG', TOSHI: '1000TOSHI', TURBO: '1000TURBO', 牛来: 'NIULAI', 龙虾: 'LONGXIA' },
  kucoin: { BTC: 'XBT', SHIB: 'SHIB', LUNC: 'LUNC', LUNA2: 'LUNA', PEPE: 'PEPE', FLOKI: 'FLOKI', XEC: 'XEC', SATS: '10000SATS', CAT: '10000CAT', DODOX: 'DODO', NEIRO: 'NEIROCTO', ACT: 'ACTSOL', RAYSOL: 'RAY', TST: 'TSTBSC', LAYER: 'SOLAYER', RED: 'REDSTONE', PHAROS: 'PROS', DATAIP: 'DATA', 币安人生: 'BINANCELIFE', 哈基米: 'HAJIMI', 牛来: 'NIULAI', 龙虾: 'LONGXIA' } };
/* 계약 하나에 든 코인 수와 코인 이름: 1000PEPE → 1000, PEPE */
const odd = n => n.charCodeAt(0) === 49 || n.charCodeAt(n.length - 1) === 48; /* 1로 시작하거나 0으로 끝나는 이름만 묶음일 수 있음 */
const unit = n => !odd(n) ? 1 : n === '1MBABYDOGE' ? 1e6 : +(/^(1000000|10000|1000)(?=[A-Z])|(1000000|10000|1000)$/.exec(n) || [1])[0];
const bare = n => !odd(n) ? n : n === '1MBABYDOGE' ? 'BABYDOGE' : n.replace(/^(1000000|10000|1000)(?=[A-Z])|(1000000|10000|1000)$/, '');
const BNM = new Map(BNC.map(n => [bare(n), n])), bnSym = b => (BNM.get(b) || b) + 'USDT'; /* PEPE → 1000PEPEUSDT */
/* 바이낸스식 심볼 → 그 거래소 이름과 가격에 곱할 배수. 없는 것이 확실하면 null */
const xname = (x, s) => { const n = s.endsWith('USDT') ? s.slice(0, -4) : s, m = XA[x][bare(n)] ?? (x === 'mexc' ? bare(n) : n); return m ? [m, unit(n) / unit(m)] : null; };
/* 거꾸로: Bybit 심볼 → 바이낸스 목록에 적힌 이름 (PUMPFUNUSDT → PUMP). 목록에 없거나 이름만 같은 다른 코인이면 '' */
const BYN = new Map(Object.entries(XA.bybit).map(([b, y]) => [y, b]));
const bnOf = sy => { if (!sy.endsWith('USDT')) return ''; const y = sy.slice(0, -4), n = BNM.get(BYN.get(y) ?? bare(y)); return n && (xname('bybit', n + 'USDT') || [])[0] === y ? n : ''; };
const xsym = (x, m) => encodeURIComponent(m) + (x === 'mexc' ? '_USDT' : x === 'kucoin' ? 'USDTM' : 'USDT');
/* 이번 실행에서 거래소마다: ok 통한 적 있음, bad 거절한 이유, first 맨 처음 보낸 요청, err 실패한 횟수. MXT = MEXC에 보낸 때 */
let PXS = {}, BULK = {}, MXT = []; const REQ_MAX = 47, NOCOIN = { bybit: '10001', mexc: '1001' }; /* 텔레그램 보낼 몫을 남김 */
async function ask(x, u, how) { /* how: 1이면 글자 그대로, 함수면 그 함수로 풂, 없으면 JSON */
  const S = PXS[x] || (PXS[x] = {}); if (!S.ok && S.first) await S.first.catch(() => {});
  if (S.bad) throw new Error(S.bad);
  const go = (async () => { for (let n = 0; ; n++) {
    if (!SITE() && REQN >= REQ_MAX) throw new Error('이번 실행의 요청 한도');
    if (x === 'mexc') { const now = Date.now(), at = Math.max(now, (MXT.at(-18) || 0) + 2050); MXT.push(at); if (at > now) await nap(at - now); } /* MEXC는 2초에 20개까지라 18개까지는 바로, 그다음은 18개 앞의 요청에서 2초가 지난 뒤에 */
    let r = null, t = '', d = null, why = '';
    try { REQN++; r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(1e4) }); t = await r.text(); if (!r.ok) why = 'HTTP ' + r.status; else if (how !== 1) d = (how || JSON.parse)(t); } catch (e) { why = e.message || '연결 실패'; }
    /* HTTP는 200인데 답 안에 오류 번호가 든 경우: 요청 제한이면 두 번, 거래소 쪽 잠깐 오류(Bybit 10016 등)면 한 번 다시 묻고 그 코인만 실패로 봄. 없는 코인(NOCOIN)이라는 답은 그대로 돌려줌 */
    const c = d ? String(x === 'bybit' ? d.retCode : x === 'mexc' && d.success ? 0 : d.code) : '', lim = (r && r.status === 429) || /^(510|10006|10018|429\d*)$/.test(c);
    if (lim && n < 2) { await nap(1500 * (n + 1)); continue; }
    if (!why && !lim && x !== 'kucoin' && c && c !== '0' && c !== NOCOIN[x]) { if (!n) { await nap(700); continue; } S.ok = 1; throw new Error(`${XN[x]} 오류 ${c}`); }
    if (how !== 1 && r && (r.status === 400 || r.status === 404)) { S.ok = 1; return {}; } /* 그런 코인이 없음 */
    if (!why && !lim) { S.ok = 1; return how === 1 ? t : d; }
    why = `${XN[x]} ${why || '요청 제한'}`; S.err = (S.err || 0) + 1; if (!S.ok || S.err >= 3) S.bad = why; throw new Error(why); } })();
  if (!S.ok && !S.first) S.first = go; return go; }
const IVM = { '5m': 5, '15m': 15, '1h': 60, '4h': 240 }, MXI = { '5m': 'Min5', '15m': 'Min15', '1h': 'Min60', '4h': 'Hour4' };
/* 거래소별 봉: (이름, 배수, 주기, 봉 길이 ms, 처음, 끝, 필요한 값) → 값마다 한 줄씩 { t 시작 시각, o 시, h 고, l 저, c 종, v 수량, q 거래대금 }, 오래된 것부터. 그 거래소에 없는 코인이면 null
   투매 때는 한 분에 20개 코인을 보므로, CPU를 아끼려고 MEXC 답에서는 필요한 줄만 골라 풂 */
const MXK = { t: 'time', o: 'open', h: 'high', l: 'low', c: 'close', v: 'vol', q: 'amount' }, RWK = { o: 1, h: 2, l: 3, c: 4, v: 5, q: 6 };
const mxPick = need => s => { const d = {}; for (const k of 't' + need) { const q = `"${MXK[k]}":[`, i = s.indexOf(q), a = i + q.length - 1; if (i < 0) { const r = JSON.parse(s), z = r.data; r.data = z && z.time ? Object.fromEntries(Object.entries(MXK).map(([k, v]) => [k, z[v]])) : null; return r; } d[k] = JSON.parse(s.slice(a, s.indexOf(']', a) + 1)); } return { success: true, data: d }; };
const rowCols = (L, f, need) => { const K = { t: L.map(r => +r[0]) }; for (const k of need) { const i = RWK[k], m = i < 5 ? f : 1; K[k] = L.map(r => r[i] * m); } return K; };
const CANDLE = {
  async mexc(m, f, iv, w, a, b, need) { const K = (await ask('mexc', `${MXU}/kline/${xsym('mexc', m)}?interval=${MXI[iv]}&start=${Math.floor(a / 1e3)}&end=${Math.floor(b / 1e3)}`, mxPick(need))).data; if (!K) return null;
    K.t = K.t.map(t => t * 1e3); if (f !== 1) for (const k of need) if (RWK[k] < 5) K[k] = K[k].map(v => v * f); return K; },
  async bybit(m, f, iv, w, a, b, need) { const L = (await ask('bybit', `${BYU}/kline?category=linear&symbol=${xsym('bybit', m)}&interval=${IVM[iv]}&start=${a}&end=${b}&limit=1000`)).result?.list; return L ? rowCols(L.reverse(), f, need) : null; },
  async kucoin(m, f, iv, w, a, b, need) { const o = []; for (let t = a; t <= b; t += 200 * w) { /* 한 번에 200개까지 */
      const L = (await ask('kucoin', `${KCU}/kline/query?symbol=${xsym('kucoin', m)}&granularity=${IVM[iv]}&from=${t}&to=${Math.min(b, t + 200 * w - 1)}`)).data; if (!Array.isArray(L)) return null; o.push(...L); } return rowCols(o, f, need); } };
/* 봉 n개를 세로줄로. from이 없으면 지금 만들어지는 봉까지 최근 n개, 있으면 그때부터 n개. now를 주면 그때까지 마감된 봉만 남김. w = 봉 길이(ms) */
async function cols(s, iv, n, { need = 'ohlc', now = 0, from = 0, order = ['mexc', 'bybit', 'kucoin'] } = {}) {
  if (SITE()) return kcols(await candles(s, iv, n, from), now);
  const w = IVM[iv] * 6e4, at = Date.now(), a = from || Math.floor(at / w) * w - (n - 1) * w, b = from ? from + n * w - 1 : at; let err = null;
  for (const x of order) { const m = xname(x, s); if (!m) continue;
    try { const K = await CANDLE[x](m[0], m[1], iv, w, a, b, need); if (!K || !K.t.length) continue; SRCS[x] = (SRCS[x] || 0) + 1;
      let i = 0, z = K.t.length; while (i < z && K.t[i] < a) i++; z = Math.min(z, i + n); while (now && z > i && K.t[z - 1] + w > now) z--;
      if (i || z < K.t.length) for (const k in K) K[k] = K[k].slice(i, z); K.w = w; return K; } catch (e) { err = err || e; } }
  throw err || new Error(s + ' 선물을 찾지 못함'); }
/* 같은 봉을 바이낸스 모양의 줄 [시작, 시, 고, 저, 종, 수량, 끝, 거래대금]로 */
async function candles(s, iv, n, from = 0, order, get = j) {
  if (SITE()) return get(`${FAPI}/fapi/v1/klines?symbol=${s}&interval=${iv}${from ? '&startTime=' + from : ''}&limit=${n}`);
  const K = await cols(s, iv, n, { need: 'ohlcvq', from, order }); return K.t.map((t, i) => [t, K.o[i], K.h[i], K.l[i], K.c[i], K.v[i], t + K.w - 1, K.q[i]]); }
/* 전체 선물 시세: 거래소 심볼 → 그 코인의 글자 조각. 값은 fld로 하나씩 읽음 */
const bulk = x => BULK[x] || (BULK[x] = ask(x, x === 'mexc' ? MXU + '/ticker' : BYU + '/tickers?category=linear', 1).then(t => { const m = new Map(), P = t.split('"symbol":"');
  for (let i = 1; i < P.length; i++) m.set(P[i].slice(0, P[i].indexOf('"')), P[i]); if (!m.size) throw new Error(XN[x] + ' 전체 시세가 비어 있음'); return m; }));
const fld = (p, k) => { const i = p.indexOf('"' + k + '":'); if (i < 0) return null; let a = i + k.length + 3; const c0 = p.charCodeAt(a); if (c0 === 34) return p.slice(++a, p.indexOf('"', a)); if (c0 === 91) a++;
  let b = a; for (let c; b < p.length && (c = p.charCodeAt(b)) !== 44 && c !== 125 && c !== 93; b++); return p.slice(a, b); };
/* 코인 이름으로 지금 값 찾기 (Bybit, 막힌 분에는 MEXC). 코인 1개 기준: p 가격, c 24시간 변동 %, f 펀딩비 %, ix 지수(현물 평균) 가격. k = 사이트 '한눈에'가 보여 주는 계약(바이낸스, 거기 없으면 Bybit) 하나에 든 코인 수 */
async function quotes() { let x = 'bybit', m; try { m = await bulk(x); } catch (e) { x = 'mexc'; m = await bulk(x); }
  return { src: XN[x], of(b) { const a = xname(x, bnSym(b)); if (!a) return null;
    /* 바이낸스 목록에 있는 코인은 이름을 확인해 둔 것이라 그 이름으로만 찾음 (이름만 같은 다른 코인을 집지 않게) */
    for (const n of BNM.has(b) ? [a[0]] : [a[0], '1000' + b, '10000' + b]) { const p = m.get(n + (x === 'mexc' ? '_USDT' : 'USDT')); if (!p) continue; const k = unit(n), g = q => +fld(p, q), v = g('lastPrice'); if (!(v > 0)) continue;
      return { p: v / k, c: g(x === 'mexc' ? 'riseFallRatesOfTimezone' : 'price24hPcnt') * 100, f: g('fundingRate') * 100, ix: (g('indexPrice') || v) / k, k: BNM.has(b) ? unit(BNM.get(b)) : x === 'bybit' ? k : 1 }; } return null; } }; }

async function checkPrice(env, cfg, out) {
  const coins = cfg.coins || []; if (!coins.length || !(cfg.move > 0 || cfg.fund > 0)) return;
  const Q = await quotes();
  for (const b of coins) {
    const x = Q.of(b); if (!x) continue; const { c, f, p } = x;
    if (cfg.move > 0 && Math.abs(c) >= cfg.move && await once(env, 'mv:' + b + ':' + Math.sign(c) + ':' + Math.floor(Math.abs(c) / cfg.move), cfg.cool || 60))
      out.push({ t: `📈 ${b} 24시간 ${c >= 0 ? '+' : ''}${c.toFixed(1)}% · $${fmt(p)}`, b });
    if (cfg.fund > 0 && Math.abs(f) >= cfg.fund && await once(env, 'fd:' + b + ':' + Math.sign(f), cfg.cool || 60))
      out.push({ t: `💸 ${b} 펀딩비 ${f >= 0 ? '+' : ''}${f.toFixed(4)}% (${Q.src})`, b });
  }
}

/* 김프는 홀수 분에만 (짝수 분에는 업비트 상장을 봄). 업비트에는 볼 코인만 묻고, 원화 목록(KV upk, 상장 확인이 남김)이 없거나 그사이 바뀌어 거절하면 전체를 받음 */
async function checkKimp(env, cfg, out) {
  if (!(cfg.kimp > 0) || (!env.DRY && Math.floor(Date.now() / 6e4) % 2 === 0)) return;
  const coins = [...new Set(cfg.kimpCoins?.length ? cfg.kimpCoins : cfg.coins || [])]; if (!coins.length) return;
  const U = cfg.list === false || !env.STATE ? null : JSON.parse(await env.STATE.get('upk') || 'null'), S = U && new Set(U), my = S && coins.filter(b => S.has(b)); if (my && !my.length) return;
  const every = () => j(UPB + '/ticker/all?quote_currencies=KRW'), want = new Set(coins);
  const [all, fx, Q] = await Promise.all([
    my ? j(`${UPB}/ticker?markets=${my.map(b => 'KRW-' + b).join(',')}`).catch(every) : every(),
    j('https://open.er-api.com/v6/latest/USD').then(d => d.rates.KRW),
    quotes() // 선물 전체 시세에 든 지수(여러 거래소 현물 평균) 가격. 다른 확인과 같이 써서 요청이 늘지 않음
  ]);
  for (const u of all) { const b = u.market.slice(4); if (!want.has(b)) continue; const g = Q.of(b)?.ix; if (!(g > 0)) continue;
    const k = (u.trade_price / (g * fx) - 1) * 100, w = u.trade_price;
    if (Math.abs(k) >= cfg.kimp && await once(env, 'kp:' + b + ':' + Math.sign(k), cfg.cool || 60))
      out.push({ t: `🇰🇷 ${b} 김프 ${k >= 0 ? '+' : ''}${k.toFixed(2)}% · 업비트 ${w >= 1e3 ? comma(w) : +w.toPrecision(4)}원`, b, p: 'kimp' });
  }
}

/* 지갑은 주소·체인 하나에 요청 1개(최근 50건, 100KB 안팎)라 한 분에 WN개씩 돌아가며 봄. 마지막으로 본 뒤 새 기록이 없으면 JSON으로 풀지 않고 넘어감 (CPU 아끼기) */
const WN = 4, walN = cfg => Math.min(WN, (cfg.wallets || []).length);
async function checkWallets(env, cfg, out, errs) {
  const W = cfg.wallets || []; if (!W.length) return; const n = env.DRY ? W.length : WN, at = Math.floor(Date.now() / 6e4) % Math.ceil(W.length / n) * n;
  for (const w of W.slice(at, at + n)) {
    try {
      const t = await j(`https://${w.chain}.blockscout.com/api/v2/addresses/${w.addr}/token-transfers`, 0, 1);
      const key = 'w:' + w.chain + ':' + w.addr.toLowerCase();
      const last = (env.STATE ? +(await env.STATE.get(key) || 0) : 0) || env.SINCE || 0;
      if (last && !(t.match(/"timestamp":\s*"[^"]+/g) || []).some(s => Date.parse(s.slice(s.lastIndexOf('"') + 1)) > last)) continue;
      const items = (JSON.parse(t).items || []).filter(x => !x.token?.is_scam); if (!items.length) continue;
      const newest = Date.parse(items[0].timestamp);
      if (env.STATE && newest > last) await env.STATE.put(key, String(newest)); // 새 기록이 있을 때만 씀 (무료 KV 쓰기 하루 1,000번)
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
          out.push({ t: `${outg ? (cex ? '🚨 거래소 입금' : '↗ 보냄') : '↙ 받음'} ${w.label || w.addr.slice(0, 8)}: ${fmt(q)} ${x.token?.symbol || ''}${p ? ` ($${fmt(q * p)})` : ''} ${outg ? '→' : '←'} ${nm}`, b: BNM.has(x.token?.symbol) ? x.token.symbol : [], p: 'wallet' });
      }
    } catch (e) { errs.push((w.label || w.addr) + ': ' + e.message); }
  }
}


/* ---- 급등 준비 신호 + 무효화 (사이트와 같은 조건·같은 기준) ----
   · Bybit 1시간 봉·미결제약정·롱숏 계정 비율로 봄. 체결 매수 우위(CVD)는 시장가 매수 금액이 있어야 셀 수 있는데, 그걸 주는 바이낸스·Gate가 Cloudflare를 막아서 워커에서는 나머지 4개 조건만 셈 (v8)
   · 무료 플랜 한도(실행당 요청 50개, CPU 10ms) 때문에 나눠서 봄: 전체 시세에 든 24시간 변동과 펀딩비만으로 이미 안 되는 코인은 묻지 않고, 남은 코인을 1분에 4개씩 돌아가며 봄.
     한 코인도 미결제약정 → 1시간 봉 → 롱숏 비율 순서로 묻다가 기준에 못 미칠 것이 확실해지면 그만둠
   · 상위 30개 가운데 물어볼 코인은 보통 절반쯤이라 4~5분에 한 바퀴. 미국 서버에서 돈 분은 Bybit가 막혀서 쉬므로 보통 10분쯤 */
const LEV = [[10, .25], [20, .25], [25, .2], [50, .2], [100, .1]], MMR = .005;
/* 청산 쏠림: 미결제약정이 늘어난 봉마다 레버리지별 청산가를 어림하고, 그 뒤로 아직 안 닿은 것을 지금 가격의 위(숏)·아래(롱) 8% 안에서 더함. K = 1시간 봉, oi = 봉마다 미결제약정 금액, ls = 봉마다 롱 비율 */
function clusters(K, oi, ls, price) { const n = K.t.length, lo = K.l.slice(), hi = K.h.slice(); let up = 0, dn = 0;
  for (let i = n - 2; i >= 0; i--) { lo[i] = Math.min(lo[i], lo[i + 1]); hi[i] = Math.max(hi[i], hi[i + 1]); } /* 그 봉부터 지금까지의 최저·최고 */
  for (let i = 1; i < n; i++) { const d = oi[i] - oi[i - 1], p = K.c[i]; if (!(d > 0) || !p) continue;
    for (const [lev, w] of LEV) { const lp = p * (1 - 1 / lev + MMR), sp = p * (1 + 1 / lev - MMR);
      if (!(lo[i] <= lp) && lp >= price * .92 && lp < price) dn += d * ls[i] * w;
      if (!(hi[i] >= sp) && sp <= price * 1.08 && sp > price) up += d * (1 - ls[i]) * w; } }
  return { up, dn }; }
/* 조건마다 true·false, 아직 모르거나 끈 조건은 null */
function sigCond(d, P) { const C = [
  Math.abs(d.c24) > P.c24 ? false : d.doi != null && d.c24 != null ? d.doi >= P.oi : null,
  d.fr != null ? d.fr < P.fr : null,
  d.cvd != null ? (P.cvd === '24' ? d.cvd > 0 : d.cvd > 0 && d.cvd4 > 0) : null,
  d.up != null ? (d.up > 0 && d.up >= d.dn * P.ratio) : null,
  d.pos != null ? d.pos <= P.pos / 100 : null].map((v, i) => P.on[i] ? v : null);
  return { C, hits: C.filter(x => x === true).length }; }
const STABLE_RE = /^(USDC|USD1|FDUSD|USDE|SUSDE|TUSD|DAI|USDD|PYUSD|RLUSD|USDP|BUSD|USDS|USD0|USDG|USDQ|USDF|USDT0|EURC|EURI|EURT|AEUR|XUSD|LISUSD|FRAX|GHO|CRVUSD)$/;
const isStable = x => { if (STABLE_RE.test(String(x.symbol).replace(/USDT$/, ''))) return true; const p = +x.lastPrice, h = +x.highPrice24h, l = +x.lowPrice24h; return p > .98 && p < 1.02 && l > 0 && (h - l) / l < .01; };
const symBase = s => String(s).replace(/USDT$/, '').replace(/^(1000000|10000|1000)|(1000000|10000|1000)$/g, '');
let SRCS = {}; /* 이번 실행에서 봉을 받은 곳과 횟수 */
/* ---- 신호 기록(siglog): 워커가 본 모든 신호를 시각·가격과 함께 KV에 남김. 사이트를 안 열어도 이력이 쌓이고, /siglog 로 가져감.
   한 번 실행에 KV 쓰기는 한 번만(무료 플랜 하루 1,000회 제한). CONFIG에 log:false면 끔. 미리보기(DRY)에서는 안 적음 ---- */
let EVQ = [];
const LOG_LEN = 6e5; /* 글자 수 한도. 3,000건쯤 */
const logEv = (ev) => { EVQ.push({ ...ev, t: Date.now() }); };
const r2 = v => v == null || !isFinite(v) ? null : Math.round(v * 100) / 100;
/* 쌓이면 수백 KB라, 풀었다가 다시 싸지 않고 글자 그대로 앞에 이어 붙임 (CPU 아끼기). 한도를 넘으면 오래된 것부터 잘라 냄 */
async function flushLog(env, cfg) {
  const Q = EVQ; EVQ = []; if (!Q.length || !env.STATE || env.DRY || cfg.log === false) return 0;
  const old = await env.STATE.get('siglog') || ''; let L = '[' + Q.reverse().map(e => JSON.stringify(e)).join(',') + (old.startsWith('[{') && old.endsWith('}]') ? ',' + old.slice(1) : ']');
  if (L.length > LOG_LEN) L = L.slice(0, L.lastIndexOf('},{', LOG_LEN) + 1) + ']';
  await env.STATE.put('siglog', L); return Q.length;
}
/* 바이낸스 목록에 있는 코인 가운데 Bybit 거래대금 상위 N개 (Bybit 심볼로). 달러에 묶인 코인은 뺌 */
const topBybit = (m, N) => { const T = [], L = []; for (const [sy, q] of m) T.push([+fld(q, 'turnover24h'), sy, q]); T.sort((a, b) => b[0] - a[0]);
  for (const [, symbol, q] of T) { if (L.length >= N) break; if (bnOf(symbol) && !isStable({ symbol, lastPrice: fld(q, 'lastPrice'), highPrice24h: fld(q, 'highPrice24h'), lowPrice24h: fld(q, 'lowPrice24h') })) L.push(symbol); } return L; };
/* 상태는 KV sg 하나에: L = 상위 목록(3시간마다 다시), A = 살아 있는 신호 { 코인: { s 심볼, p 가격, at 시각 } }. 상위 목록에서 밀려난 코인도 신호가 끝날 때까지는 봄 */
async function checkSignals(env, cfg, out, errs) {
  const S = cfg.sig; if (!S || !S.n) return;
  const P = { on: [1, 1, 1, 1, 1], c24: 3, oi: 8, fr: 0, cvd: 'both', ratio: 1.3, pos: 40, ...(S.P || {}) }, nC = P.on.filter((v, i) => v && i !== 2).length, hold = S.hold || 72; if (!nC) return;
  const K = Math.max(1, Math.min(S.k || 3, nC)); /* 셀 수 있는 조건보다 기준이 높으면(v7까지는 5개까지 고를 수 있었음) 모두 충족일 때로 봄 */
  let m; try { m = await bulk('bybit'); } catch (e) { return; } /* 미국 서버에서 돈 분: 미결제약정·롱숏 비율을 줄 곳이 없어서 쉼 */
  const now = Date.now(), H = 36e5, all = env.SLICE === 'all', N = Math.min(30, S.n), Z = JSON.parse((env.STATE && await env.STATE.get('sg')) || '{}'), A = Z.A || (Z.A = {}); let dirty = false;
  if (!Z.L || Z.n !== N || now - Z.t > 3 * H) { Z.L = topBybit(m, N); Z.n = N; Z.t = now; dirty = true; }
  for (const b in A) if (now - A[b].at > (hold + 24) * H) { delete A[b]; dirty = true; } /* 시세가 사라져서 끝을 못 알린 신호 */
  /* 아직 모르는 조건이 모두 맞는다고 쳤을 때의 충족 개수 */
  const hope = d => { const { C, hits } = sigCond(d, P); return hits + C.filter((v, i) => v === null && P.on[i] && i !== 2).length; };
  const Q = []; for (const sy of new Set([...Object.values(A).map(v => v.s), ...Z.L])) { const q = m.get(sy); if (!q) continue;
    const x = { sy, b: symBase(sy), p: +fld(q, 'lastPrice'), d: { c24: +fld(q, 'price24hPcnt') * 100, fr: +fld(q, 'fundingRate') * 100 } }; if (x.p > 0 && (A[x.b] || hope(x.d) >= K)) Q.push(x); }
  /* 5분 가운데 급등락을 적는 분(4)을 뺀 네 분에 번호를 매겨 차례로 */
  const per = Math.max(2, Math.min(4, Math.floor((REQ_MAX - REQN - 12) / 3))), min = Math.floor(now / 6e4), sl = env.SLICE != null ? env.SLICE : (Math.floor(min / 5) * 4 + min % 5) % Math.max(1, Math.ceil(Q.length / per));
  const NM = ['포지션 누적', '펀딩 음수', '체결 매수 우위', '숏 클러스터', '바닥권'], say = [], log = [];
  await Promise.all((all ? Q : Q.slice(sl * per, sl * per + per)).map(async ({ sy, b, p, d }) => { try {
    const v = A[b], u = `category=linear&symbol=${encodeURIComponent(sy)}`, more = () => v || hope(d) >= K; let O = null, B = null;
    const oi = async () => { if (O) return; O = (await ask('bybit', `${BYU}/open-interest?${u}&intervalTime=1h&limit=50`)).result?.list || []; if (O.length >= 25) d.doi = (+O[0].openInterest / +O[24].openInterest - 1) * 100; };
    if (P.on[0] && Math.abs(d.c24) <= P.c24) { await oi(); if (!more()) return; }
    if (P.on[3] || P.on[4]) { B = await CANDLE.bybit(sy.slice(0, -4), 1, '1h', H, Math.floor(now / H) * H - 47 * H, now, 'hlc'); if (!B || B.t.length < 5) B = null;
      if (B) { SRCS.bybit = (SRCS.bybit || 0) + 1; const hi = Math.max(...B.h), lo = Math.min(...B.l); d.pos = hi > lo ? (p - lo) / (hi - lo) : null; if (!more()) return; } }
    if (P.on[3] && B) { const [R] = await Promise.all([ask('bybit', `${BYU}/account-ratio?${u}&period=1h&limit=50`).then(r => new Map((r.result?.list || []).map(q => [+q.timestamp, +q.sellRatio ? +q.buyRatio / +q.sellRatio : 1]))), oi()]);
      const M = new Map(O.map(q => [+q.timestamp, +q.openInterest])), usd = [], ls = []; let po = null, r = 1;
      for (let i = 0; i < B.t.length; i++) { const t = B.t[i]; po = M.get(t + H) ?? M.get(t) ?? po; r = R.get(t + H) ?? R.get(t) ?? r; usd.push((po || 0) * B.c[i]); ls.push(r / (1 + r)); }
      Object.assign(d, clusters(B, usd, ls, p)); }
    const { C, hits } = sigCond(d, P), on = C.map((v, i) => v ? NM[i] : '').filter(Boolean).join(', ');
    if (!v) { if (hits < K) return; await oi().catch(() => {});
      say.push({ t: `🚀 ${b} 급등 준비 ${hits}개 충족 (${on}) · ${fmt(p)} · 24h ${d.c24 >= 0 ? '+' : ''}${d.c24.toFixed(1)}% · OI ${d.doi != null ? (d.doi >= 0 ? '+' : '') + d.doi.toFixed(1) + '%' : '–'}`, k: 'ref', b });
      log.push({ k: 'ready', b, s: sy, p, n: hits, c: C.map(v => v ? 1 : 0).join(''), r24: r2(d.c24), doi: r2(d.doi), fr: d.fr == null ? null : Math.round(d.fr * 1e4) / 1e4, pos: r2(d.pos) }); A[b] = { s: sy, p, at: now }; dirty = true; return; }
    const r = (p / v.p - 1) * 100, hrs = (now - v.at) / H, rs = `${r >= 0 ? '+' : ''}${r.toFixed(1)}%`, why = hits < Math.max(1, K - 1) ? 'inv' : hrs >= hold ? 'hold' : ''; if (!why) return;
    say.push({ t: why === 'inv' ? `⚠️ ${b} 신호 무효화: 충족 ${hits}개로 줄어듦 · 신호 뒤 ${rs} (${hrs.toFixed(0)}시간)` : `⏰ ${b} 신호 ${hold}시간 경과 · 신호 뒤 ${rs} · 정리 여부 확인`, k: 'ref', b });
    log.push({ k: 'ready-end', b, s: sy, p, why, r: r2(r), h: r2(hrs) }); delete A[b]; dirty = true;
  } catch (e) { errs.push(sy + ' ' + e.message); } }));
  /* 상태를 먼저 적고 알림: KV에 못 적었으면 다음 바퀴에 다시 봄 (같은 알림을 되풀이하지 않게) */
  if (dirty && env.STATE) await env.STATE.put('sg', JSON.stringify(Z)); out.push(...say); log.forEach(logEv);
}

/* ---- 급등락 기록 (v8): 24시간 ±5% 넘게 움직이고 거래대금이 평소(그 앞 7일 하루 평균)의 3배를 넘은 코인을 siglog에 적음. 같은 코인·같은 방향은 하루에 한 번
   · 5분마다 한 번(급등 준비를 쉬는 분) Bybit 전체 시세에서 ±5% 넘은 코인을 고르고, 평소 거래대금은 코인마다 하루 한 번만 4시간 봉으로 구해 KV surge에 적어 둠. 처음 보는 코인은 한 번에 scanN개(기본 6)까지, 많이 움직인 것부터
   · Bybit 값만 씀: 배수가 바이낸스와 가장 비슷했고(2026-12-22, 바이낸스에서 걸린 14개 중 Bybit에 있는 11개가 모두 걸림. MEXC는 8개), 미국 서버에서 돈 분은 쉼
   · v7까지 하던 반등 후보·과열 조합 찾기(KV candlog, scanhb)는 바이낸스 현물 매수·매도 금액이 있어야 해서 뺌. 사이트 '오늘의 후보'는 브라우저에서 직접 훑음
   · surge:false나 scan:false, log:false면 끔 ---- */
async function checkSurge(env, cfg, room) {
  if (cfg.scan === false || cfg.log === false || cfg.surge === false || !env.STATE || env.DRY || room < 1) return null;
  let m; try { m = await bulk('bybit'); } catch (e) { return null; }
  const now = Date.now(), D = 864e5, H4 = 144e5, Z = JSON.parse(await env.STATE.get('surge') || '{}'), B = Z.b || (Z.b = {}), L = Z.l || (Z.l = {}), pick = []; let got = 0, dirty = false; /* b = 평소 하루 거래대금 { 코인: [금액, 구한 시각] }, l = 적은 시각 { 코인:방향: 시각 } */
  for (const [sy, q] of m) { const c = +fld(q, 'price24hPcnt'); if (!(Math.abs(c) >= .05)) continue; const n = bnOf(sy), v = +fld(q, 'turnover24h'); if (!n || !(v >= 5e5) || STABLE_RE.test(n)) continue;
    const b = bare(n), key = b + (c > 0 ? ':u' : ':d'); if (!(now - (L[key] || 0) < D)) pick.push({ sy, q, n, b, c, v, key }); }
  const see = x => { const vr = x.v / B[x.b][0]; if (!(vr >= 3)) return; got++; dirty = true; L[x.key] = now;
    logEv({ k: x.c > 0 ? 'surge-up' : 'surge-dn', b: x.b, s: x.n + 'USDT', p: +fld(x.q, 'lastPrice') * unit(x.n) / unit(x.sy.slice(0, -4)), r24: r2(x.c * 100), vr: r2(vr), v24: Math.round(x.v), x: 'bybit' }); };
  const ask1 = []; for (const x of pick) { const o = B[x.b]; if (o && now - o[1] < D) see(x); else ask1.push(x); }
  const part = ask1.sort((a, b) => Math.abs(b.c) - Math.abs(a.c)).slice(0, Math.max(1, Math.min(12, room, +cfg.scanN || 6))), e = Math.floor((now - D) / H4) * H4;
  await Promise.all(part.map(async x => { try { const K = await CANDLE.bybit(x.sy.slice(0, -4), 1, '4h', H4, e - 42 * H4, e - 1, 'q'); if (!K) return; dirty = true;
    /* 사흘 치가 안 되는 새 코인은 비교할 평소가 없어서 하루 동안 건너뜀 (Infinity는 JSON에 못 적으니 큰 수로) */
    B[x.b] = [K.t.length >= 18 ? Math.round(K.q.reduce((a, v) => a + v, 0) / K.t.length * 6) : 1e18, now]; see(x); } catch (e) {} }));
  if (dirty) { for (const k in B) if (now - B[k][1] > D) delete B[k]; for (const k in L) if (now - L[k] > D) delete L[k]; await env.STATE.put('surge', JSON.stringify(Z)); }
  return { n: pick.length, ask: ask1.length, got }; }
/* ---- 가격 알림선: 사이트에서 /lines 로 올린 가격에 닿으면 한 번 알리고 지움 ----
   · 선은 '한눈에'에 보이던 계약 값(1000PEPE처럼 묶음이면 그 묶음 값)으로 그은 것. sc = 그 계약 하나에 든 코인 수. sc가 없는 예전 선(v8까지)은 바이낸스 계약, 거기 없으면 Bybit 계약 단위로 봄
   · 사이트도 창이 열려 있으면 같은 함수로 봄 (lines.check)
   · v15: 끝난 선은 지우지 않고 x(끝난 시각)를 적어 30일 남겨 둠. 닿은 것은 h(그때 가격)도. 기기마다 올린 목록은 lineMerge로 합침. 그래야 한 기기가 옛 목록을 올려도 다른 기기에서 그은 선이 사라지거나 지운 선이 되살아나지 않음.
     사이트가 먼저 본 선은 /lines로 올라올 때 바로 텔레그램으로 보냄. 같은 선은 한 번만 (KV c:ln:<id>) ---- */
const lineMerge = (...Ls) => { const M = new Map(), old = Date.now() - 30 * 864e5; /* 사이트의 lnMerge(common.js)와 같은 규칙 */
  for (const l of Ls.flat()) if (l && l.id != null) { const o = M.get(l.id); if (!o || (l.x && !o.x) || (l.h != null && o.h == null)) M.set(l.id, l) }
  return [...M.values()].filter(l => !l.x || l.x > old); };
const lineTxt = l => ({ t: `🎯 ${l.sym} ${l.dir === 'above' ? '상향 돌파' : '하향 이탈'} ${fmt(l.price)} · 지금 ${fmt(l.h)}${l.note ? ' · ' + l.note : ''}`, k: 'go', b: l.sym }), lineGet = async env => { const L = JSON.parse(await env.STATE.get('lines') || '[]'); return Array.isArray(L) ? L : []; };
async function lineCheck(L) { const Q = await quotes(), hit = [], keep = [];
  for (const l of L) { const q = Q.of(l.sym), p = q && +(q.p * (l.sc || q.k)).toPrecision(12);
    if (q && (l.dir === 'above' ? p >= l.price : p <= l.price)) hit.push({ l, p }); else keep.push(l); }
  return { hit, keep }; }
const lines = { check(L) { BULK = {}; PXS = {}; return lineCheck(L); } };
async function checkLines(env, cfg, out) {
  if (!env.STATE) return; const L = (await lineGet(env)).filter(l => !l.x); if (!L.length) return;
  const { hit } = await lineCheck(L), H = hit.map(({ l, p }) => ({ ...l, x: Date.now(), h: p })); if (!H.length) return;
  for (const l of H) if (env.DRY || await once(env, 'ln:' + l.id, 1440)) out.push(lineTxt(l));
  if (!env.DRY) await env.STATE.put('lines', JSON.stringify(lineMerge(await lineGet(env), H)));
}
/* 사이트에서 올린 목록을 합치고, 합친 것을 돌려줌. 사이트가 먼저 본 선이면 여기서 폰으로 보냄 (한 시간 안의 것만). 500개가 넘으면 끝난 선부터 버림 */
async function linesPost(env, cfg, b) { const old = await lineGet(env), M = lineMerge(old, b), L = M.length > 500 ? [...M.filter(l => !l.x), ...M.filter(l => l.x)].slice(0, 500) : M, done = new Set(old.filter(l => l.x).map(l => l.id)), say = [];
  for (const l of L) if (l.h != null && !done.has(l.id) && Date.now() - l.x < 36e5 && await once(env, 'ln:' + l.id, 1440)) say.push(lineTxt(l));
  if (JSON.stringify(L) !== JSON.stringify(old)) await env.STATE.put('lines', JSON.stringify(L));
  let err; if (say.length) try { await tg(env, cfg, pack(say, cfg)); } catch (e) { err = e.message; }
  return { ok: true, n: L.filter(l => !l.x).length, lines: L, tg: err }; }
/* ---- 주간 리포트: 매주 월요일 오전 9시(한국)에 지난 7일 매매 요약 ---- */
async function checkWeekly(env, cfg, out) {
  if (!env.STATE || cfg.weekly === false) return; const now = new Date(Date.now() + 9 * 36e5);
  if (!env.FORCE_WEEKLY && !(now.getUTCDay() === 1 && now.getUTCHours() === 9 && now.getUTCMinutes() < 5)) return;
  const wk = now.toISOString().slice(0, 10); if (env.FORCE_WEEKLY || await once(env, 'wk:' + wk, 60 * 24)) return weekly(env, out); }
async function weekly(env, out) {
  const T = JSON.parse(await env.STATE.get('journal') || '[]').filter(t => t.c >= Date.now() - 7 * 864e5);
  if (!T.length) { out.push({ t: '📒 주간 리포트: 지난 7일 동안 끝난 매매가 없어요.', p: 'journal' }); return; }
  const usd = T.every(t => t.u != null), v = t => usd ? t.u : t.p, sum = T.reduce((a, t) => a + v(t), 0), w = T.filter(t => v(t) > 0).length;
  const f = x => usd ? (x >= 0 ? '+$' : '−$') + Math.abs(x).toFixed(0) : (x >= 0 ? '+' : '') + x.toFixed(2) + '%';
  const by = k => { const m = {}; for (const t of T) for (const g of [].concat(t[k] || [])) { m[g] = m[g] || { n: 0, s: 0 }; m[g].n++; m[g].s += v(t); } return Object.entries(m); };
  const setups = by('s').sort((a, b) => b[1].s - a[1].s), mis = by('m').sort((a, b) => b[1].n - a[1].n);
  const lines = [`📒 주간 리포트 (지난 7일)`, `매매 ${T.length}건 · 승률 ${(w / T.length * 100).toFixed(0)}% · 손익 ${f(sum)}`];
  if (setups.length) lines.push(`가장 잘 된 셋업: ${setups[0][0] || '(없음)'} ${f(setups[0][1].s)}` + (setups.length > 1 ? ` · 가장 안 된 셋업: ${setups.at(-1)[0] || '(없음)'} ${f(setups.at(-1)[1].s)}` : ''));
  if (mis.length) lines.push(`가장 많이 한 실수: ${mis[0][0]} ${mis[0][1].n}번 (${f(mis[0][1].s)})`);
  const best = T.slice().sort((a, b) => v(b) - v(a))[0], worst = T.slice().sort((a, b) => v(a) - v(b))[0];
  lines.push(`최고 ${best.y} ${f(v(best))} · 최악 ${worst.y} ${f(v(worst))}`); out.push({ t: lines.join('\n'), p: 'journal' });
}

/* ---- 체인 갭 (2026-12-08, 12-11 다시 씀): 사이트 '체인 갭'에서 /gap 으로 올린 감시 목록(앞의 12개)을 2분마다 확인.
   무료 플랜 요청 수(실행당 50개)를 아끼려고 DexScreener는 체인별로 한 번에, Symbiosis 호스트 체인은 RPC 묶음 한 번,
   거래소 체인별 입출금은 10분마다 한 토큰씩 돌아가며 (실행당 많아야 9개 정도).
   KV 쓰기는 10분에 한 번(gapst) + 유동성 기록이 새로 잡혔을 때 + 알림 낼 때만.
   계산은 사이트와 같음: 싼 쪽 → 비싼 쪽, 브릿지 뒤 = 교환비 × 가격 차 − 1, 진입 신호 = 그 교환비가 바닥에서 회복하는 순간 ---- */
const GHOST = ['https://symbiosis.calderachain.xyz/http', 'https://mainnet-replica.symbiosis.finance'];
async function ghrpc(batch) { const res = [];
  for (let s = 0; s < batch.length; s += 80) { const part = batch.slice(s, s + 80); let err = null, got = null;
    for (const u of GHOST) { try { REQN++; const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json', ...UA }, body: JSON.stringify(part.map(([m, p], i) => ({ jsonrpc: '2.0', id: i, method: m, params: p }))) });
        if (!r.ok) throw new Error('HTTP ' + r.status); const d = await r.json(); if (!Array.isArray(d)) throw new Error('묶음 요청을 받지 않아요');
        const o = []; for (const x of d) o[x.id] = x; got = part.map((_, i) => o[i] && !o[i].error ? { r: o[i].result } : { e: o[i]?.error?.message || '응답 없음' }); break; } catch (e) { err = e; } }
    if (!got) throw new Error('Symbiosis RPC ' + (err?.message || '')); res.push(...got); }
  return res; }
const gw = n => BigInt(n).toString(16).padStart(64, '0');
const gwords = h => { h = (h || '0x').slice(2); const o = []; for (let i = 0; i < h.length; i += 64) o.push(BigInt('0x' + (h.slice(i, i + 64) || '0'))); return o; };
const graw = (x, d) => BigInt(Math.round(x * 1e6)) * 10n ** BigInt(d) / 1000000n;
const GDS = { 56: 'bsc', 85918: 'ton', 1: 'ethereum', 8453: 'base', 42161: 'arbitrum', 137: 'polygon', 43114: 'avalanche', 10: 'optimism', 728126428: 'tron', 5426: 'solana', 324: 'zksync', 59144: 'linea', 81457: 'blast', 5000: 'mantle', 534352: 'scroll', 80094: 'berachain', 146: 'sonic', 2741: 'abstract' };
const GN = { 56: 'BSC', 85918: 'TON', 1: 'ETH', 8453: 'Base', 42161: 'Arbitrum', 137: 'Polygon', 43114: 'Avalanche', 10: 'Optimism', 728126428: 'Tron', 5426: 'Solana', 324: 'zkSync', 59144: 'Linea', 81457: 'Blast', 5000: 'Mantle', 534352: 'Scroll', 80094: 'Berachain', 146: 'Sonic', 2741: 'Abstract' };
const GT = { dep: '0xf5dd9317b9e63ac316ce44acc85f670b54b339cfa3e9076e1dd55065b922314b', wd: '0xfb80d861da582b723be2d19507ce3e03851820c464abea89156ec77e089b1ad9', fill: '0x4941e18a2bcbb0f9fa0081238f26793a8ad8c202b913ae8bf5f7e523f68ff137', st: '0x409295ac74e8693e50d9c1104ed31735b01ce0bbb0772e2fc4392180993c8a94', pause: '0x62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258', unpause: '0x5db9ee0a495bf2e6ff9c91a7834c1ba4fdd244a5e8aa4e537bd38aeae4b073aa' };
/* 거래소마다 다른 체인 이름 → 같은 체인 (게이트 TON·GRAM, 쿠코인 ton·ton2처럼 한 체인이 두 이름으로 나오기도 함) */
const GCANON = [['bsc', /^(bsc|bep20|bep-20|bnb ?smart ?chain|binance ?smart ?chain)$/i], ['ton', /^(ton\d?|gram|the ?open ?network|toncoin)$/i], ['ethereum', /^(eth|erc20|erc-20|ethereum)$/i],
  ['arbitrum', /^(arb|arbevm|arbitrum|arbitrum ?one|arbi)$/i], ['base', /^(base|baseevm)$/i], ['optimism', /^(op|opeth|optimism)$/i], ['polygon', /^(matic|polygon|polygon ?pos|pol)$/i],
  ['solana', /^(sol|solana|spl)$/i], ['tron', /^(trx|trc20|trc-20|tron)$/i], ['avalanche', /^(avax|avax_c|avaxc|avax ?c-chain|avalanche( ?c-chain)?)$/i],
  ['zksync', /^(zksera|zksync|zksync ?era|zksyncera)$/i], ['linea', /^(linea|lineaeth)$/i], ['blast', /^(blast|blasteth)$/i], ['mantle', /^(mantle|mnt)$/i], ['scroll', /^(scroll|scrolleth)$/i], ['berachain', /^(bera|berachain)$/i], ['sonic', /^sonic$/i]];
const GCN = { bsc: 'BSC', ton: 'TON', ethereum: 'ETH', arbitrum: 'Arbitrum', base: 'Base', optimism: 'Optimism', polygon: 'Polygon', solana: 'Solana', tron: 'Tron', avalanche: 'Avalanche',
  zksync: 'zkSync', linea: 'Linea', blast: 'Blast', mantle: 'Mantle', scroll: 'Scroll', berachain: 'Berachain', sonic: 'Sonic' };
const gcanon = s => { s = String(s || '').trim(); for (const [k, re] of GCANON) if (re.test(s)) return k; return null; };
/* DexScreener: 체인마다 주소를 모아 한 번에 (30개까지). 토큰마다 유동성이 가장 큰 풀 */
async function gdexAll(L) { const by = {}, P = {}, E = {};
  for (const it of L) for (const s of [it.A, it.B]) { const c = GDS[s?.c]; if (c && s.addr) (by[c] = by[c] || new Set()).add(String(s.addr)); }
  await Promise.all(Object.entries(by).map(async ([c, set]) => { try {
    const d = await j(`https://api.dexscreener.com/tokens/v1/${c}/${[...set].slice(0, 30).join(',')}`);
    for (const p of Array.isArray(d) ? d : d.pairs || []) { if (p.chainId !== c || !(+p.priceUsd > 0)) continue;
      const k = c + ':' + String(p.baseToken?.address).toLowerCase(), liq = +p.liquidity?.usd || 0;
      if (!P[k] || liq > P[k].liq) P[k] = { p: +p.priceUsd, liq, dex: p.dexId }; }
  } catch (e) { E[c] = e.message; } }));
  return { P, E }; }
const gpx = (D, s) => D.P[GDS[s?.c] + ':' + String(s?.addr).toLowerCase()] || null;
/* DEX 깊이로 어림한 규모별 수익: 싼 쪽에서 USDT로 사서 → 브릿지(견적 수량 기준 교환비) → 비싼 쪽에서 팖.
   풀마다 유동성(달러)의 절반씩이 지금 가격으로 들어 있는 상수곱 풀로 봄 (v3 풀은 잔고 비율이 가격과 달라서). 사이트는 STON.fi·PancakeSwap 실제 견적을 씀 */
function gladder(C, X, rate, size, cost) { if (!(C?.liq > 0 && X?.liq > 0 && rate > 0)) return null; let best = null;
  const cx = C.liq / 2, cy = cx / C.p, xx = X.liq / 2, xy = xx / X.p;
  for (const U of [250, 500, 1000, 2500, 5000, 10000, 25000, 50000, 100000]) { if (U > C.liq * 1.2) break;
    const q1 = cy * U * .997 / (cx + U * .997); if (q1 > size * 1.05) break;
    const q2 = q1 * rate, o = xx * q2 * .997 / (xy + q2 * .997), pf = o - U - cost; if (!best || pf > best.pf) best = { U, pf }; }
  return best; }
/* 거래소 체인별 입출금. 키 = 거래소|그 거래소의 체인 ID (같은 체인이 두 번 나와도 안 겹치게) */
async function gcex(sym) { const o = {}, ok = new Set();
  await Promise.all([
    j(`https://api.gateio.ws/api/v4/spot/currencies/${sym}`).then(d => { ok.add('게이트'); for (const c of d.chains || []) o['게이트|' + c.name] = { n: c.name, ch: gcanon(c.name), v: (c.deposit_disabled ? 0 : 1) + '' + (c.withdraw_disabled ? 0 : 1) }; }).catch(() => {}),
    j(`https://api.bithumb.com/public/assetsstatus/multichain/${sym}`).then(d => { ok.add('빗썸'); for (const c of [].concat(d.data || [])) o['빗썸|' + c.net_type] = { n: c.net_type, ch: gcanon(c.net_type), v: (c.deposit_status == 1 ? 1 : 0) + '' + (c.withdrawal_status == 1 ? 1 : 0) }; }).catch(() => {}),
    j(`https://api.kucoin.com/api/v3/currencies/${sym}`).then(d => { if (d.code && d.code !== '200000') return; ok.add('쿠코인'); for (const c of d.data?.chains || []) o['쿠코인|' + c.chainId] = { n: c.chainName + (c.chainId && c.chainId !== String(c.chainName).toLowerCase() ? ' · ' + c.chainId : ''), ch: gcanon(c.chainId) || gcanon(c.chainName), v: (c.isDepositEnabled ? 1 : 0) + '' + (c.isWithdrawEnabled ? 1 : 0) }; }).catch(() => {})]);
  return { o, ok }; }
const gsg = x => (x >= 0 ? '+' : '') + x.toFixed(2) + '%';
async function checkGap(env, cfg, out, errs) {
  if (!env.STATE || cfg.gap === false) return; const now = Date.now(), min = Math.floor(now / 60e3); if (!env.FORCE_GAP && min % 2) return;
  const L = JSON.parse(await env.STATE.get('gap') || '[]').slice(0, 12); if (L.length) return gapRun(env, cfg, out, errs, L, now, min); }
async function gapRun(env, cfg, out, errs, L, now, min) {
  const ST = JSON.parse(await env.STATE.get('gapst') || '{}'), snap = min % 10 === 0 || !!env.FORCE_GAP; let dirty = snap;
  for (const k of Object.keys(ST)) if (k[0] !== '_' && !L.find(it => it.id === k)) { delete ST[k]; dirty = true; } // 목록에서 빠진 토큰
  const D = await gdexAll(L); for (const [c, e] of Object.entries(D.E)) errs.push('gap DEX ' + c + ' ' + e);
  /* 호스트 체인: 블록 번호 + 풀마다 자산 2개·정지 여부·양방향 견적 + 유동성 기록, 전부 한 묶음 */
  const PL = L.filter(it => it.pool?.addr && it.pool?.oracle), B = [['eth_blockNumber', []]], at = new Map(), call = (to, data) => ['eth_call', [{ to, data }, 'latest']];
  for (const it of PL) { const P = it.pool, st = ST[it.id] = ST[it.id] || { h: [] }, size = +it.size || 1000;
    at.set(it.id, B.length); B.push(call(P.addr, '0x9eeb6a22' + gw(P.ia)), call(P.addr, '0x9eeb6a22' + gw(P.ib)), call(P.addr, '0x5c975abb'),
      call(P.oracle, '0xa3602bee' + gw(P.ia) + gw(P.ib) + gw(graw(size, P.da ?? st.da ?? 18))), call(P.oracle, '0xa3602bee' + gw(P.ib) + gw(P.ia) + gw(graw(size, P.db ?? st.db ?? 18)))); }
  const pools = [...new Set(PL.map(it => it.pool.addr.toLowerCase()))], from = ST._blk ? ST._blk + 1 : null, li = B.length;
  if (pools.length && from) B.push(['eth_getLogs', [{ address: pools, topics: [[GT.dep, GT.wd, GT.fill, GT.st, GT.pause, GT.unpause]], fromBlock: '0x' + from.toString(16), toBlock: 'latest' }]]);
  let R = null; if (PL.length) try { R = await ghrpc(B); } catch (e) { errs.push('gap ' + e.message); }
  const head = R && !R[0].e ? parseInt(R[0].r, 16) : null;
  for (const it of L) { try {
    const th = { arb: 2, rec: 5, win: 30, cov: 10, cost: 10, ...(it.th || {}) }, A = GN[it.A.c] || String(it.A.c), Bn = GN[it.B.c] || String(it.B.c), st = ST[it.id] = ST[it.id] || { h: [] }, size = +it.size || 1000;
    const xa = gpx(D, it.A), xb = gpx(D, it.B), r = { t: now };
    if (xa && xb) { r.dir = xb.p >= xa.p ? 'ab' : 'ba'; r.R = Math.max(xa.p, xb.p) / Math.min(xa.p, xb.p); }
    const ch = r.dir === 'ba' ? Bn : A, ex = r.dir === 'ba' ? A : Bn;
    const i = at.get(it.id);
    if (R && i != null) { const [ga, gb, gp, qab, qba] = R.slice(i, i + 5), P = it.pool;
      if (ga.e || gb.e) throw new Error('풀 읽기 ' + (ga.e || gb.e));
      const wa = gwords(ga.r), wb = gwords(gb.r); st.da = Number(wa[4]); st.db = Number(wb[4]); const da = P.da ?? st.da, db = P.db ?? st.db;
      r.ca = wa[1] > 0n ? Number(wa[0] * 1000000n / wa[1]) / 1e6 : null; r.cb = wb[1] > 0n ? Number(wb[0] * 1000000n / wb[1]) / 1e6 : null;
      const rab = qab.e ? null : Number(gwords(qab.r)[0]) / 10 ** db / size, rba = qba.e ? null : Number(gwords(qba.r)[0]) / 10 ** da / size;
      if (!gp.e && BigInt(gp.r || '0x0') > 0n && await once(env, 'gp:' + it.id, 360)) out.push({ t: `⏸ ${it.sym} 브릿지 풀이 일시 정지 상태예요`, p: 'gap' });
      if (r.dir) { r.rate = r.dir === 'ab' ? rab : rba; r.rrev = r.dir === 'ab' ? rba : rab;
        if (r.rate != null) r.net = (r.rate * r.R - 1) * 100; if (r.rrev != null) r.netRev = (r.rrev / r.R - 1) * 100;
        if ((r.dir === 'ab' ? qab : qba).e && await once(env, 'gq:' + it.id, 60)) out.push({ t: `⛔ ${it.sym} 브릿지 견적 실패 (${ch}→${ex}, ${size}개): 풀 잔고 부족이거나 자산이 꺼졌어요. 가격 차 ${r.R.toFixed(3)}×`, p: 'gap' }); } }
    /* 차익 (브릿지 뒤 + DEX 깊이) · 교환비 회복 · 반대 방향 보너스 · coverage */
    const old = (st.h || []).filter(x => x.t >= now - th.win * 60e3);
    if (r.net != null && r.net >= th.arb) { const lb = gladder(r.dir === 'ab' ? xa : xb, r.dir === 'ab' ? xb : xa, r.rate, size, th.cost);
      if ((!lb || lb.pf > 0) && await once(env, 'ga:' + it.id + r.dir, 15))
        out.push({ t: `🌉 ${it.sym} 브릿지 차익 ${ch}→${ex}: 브릿지 뒤 ${gsg(r.net)} (가격 차 ${r.R.toFixed(3)}× · 교환비 ${(r.rate * 100).toFixed(1)}%)` + (lb ? ` · DEX 깊이로 어림하면 $${fmt(lb.U)} 넣을 때 +$${fmt(lb.pf)}` : ' · 슬리피지 모름'), k: 'go', p: 'gap' }); }
    if (r.rate != null) { const o = old.filter(x => x.dir === r.dir && x.rate != null);
      if (o.length) { const mn = Math.min(...o.map(x => x.rate));
        if ((r.rate - mn) * 100 >= th.rec && await once(env, 'gr:' + it.id + r.dir, th.win))
          out.push({ t: `🎯 ${it.sym} 교환비 회복 ${ch}→${ex}: ${(mn * 100).toFixed(1)}% → ${(r.rate * 100).toFixed(1)}% (${th.win}분 안) · 가격 차 ${r.R.toFixed(3)}× · 브릿지 뒤 ${gsg(r.net)}`, k: 'go', p: 'gap' }); } }
    if (r.netRev != null && r.netRev >= th.arb && await once(env, 'gb:' + it.id + r.dir, 30))
      out.push({ t: `🔁 ${it.sym} 반대 방향 보너스 ${ex}→${ch}: 교환비 ${(r.rrev * 100).toFixed(1)}%라 ${ex}에서 사서 넘겨 ${ch}에서 팔면 ${gsg(r.netRev)} (슬리피지 전)`, k: 'go', p: 'gap' });
    for (const [k, lab] of [['ca', A], ['cb', Bn]]) { const o = old.find(x => x[k] != null); if (r[k] != null && o && o[k] > 0 && Math.abs(r[k] / o[k] - 1) * 100 >= th.cov && await once(env, 'gv:' + it.id + k, th.win))
      out.push({ t: `📊 ${it.sym} ${lab} 쪽 coverage ${o[k].toFixed(3)} → ${r[k].toFixed(3)} (${th.win}분 안)`, p: 'gap' }); }
    if (snap) { st.h = (st.h || []).filter(x => x.t >= now - 3 * 36e5); st.h.push({ t: r.t, dir: r.dir, rate: r.rate ?? null, ca: r.ca ?? null, cb: r.cb ?? null }); }
  } catch (e) { errs.push('gap ' + it.sym + ' ' + e.message); } }
  /* 유동성 공급·회수·FillPool·자산 켜짐/꺼짐·일시 정지 (트랜잭션마다 한 번만, $1,000 미만 공급·회수는 생략) */
  if (head && !ST._blk) { ST._blk = head; dirty = true; }
  else if (R && from && R[li]) { const lg = R[li];
    if (lg.e) { errs.push('gap 유동성 기록 ' + lg.e); if (head && head - ST._blk > 50000) { ST._blk = head; dirty = true; } }
    else { for (const l of lg.r || []) { const pa = String(l.address).toLowerCase(), t0 = l.topics?.[0], w = gwords(l.data);
        for (const it of PL.filter(x => x.pool.addr.toLowerCase() === pa)) { const P = it.pool, st = ST[it.id] || {};
          const side = t => { const a = ('0x' + String(t || '').slice(26)).toLowerCase(); return a === String(P.sa).toLowerCase() ? 'A' : a === String(P.sb).toLowerCase() ? 'B' : null; };
          const nm = s => s === 'A' ? (GN[it.A.c] || it.A.c) : (GN[it.B.c] || it.B.c), dec = s => s === 'A' ? (P.da ?? st.da ?? 18) : (P.db ?? st.db ?? 18), pxs = s => gpx(D, s === 'A' ? it.A : it.B)?.p || null;
          const W = new Map((it.wallets || []).map(x => [String(x.addr).toLowerCase(), x.label || String(x.addr).slice(0, 8)])), who = t => { const a = ('0x' + String(t || '').slice(26)).toLowerCase(); return W.get(a) || a.slice(0, 8); };
          let m = null;
          if (t0 === GT.dep || t0 === GT.wd) { const s = side(l.topics[2]); if (!s) continue; const q = Number(w[0]) / 10 ** dec(s), p = pxs(s); if (p && q * p < 1000) continue;
            const a = who(l.topics[1]), b = who(l.topics[3]);
            m = `${t0 === GT.dep ? '💧 공급' : '🩸 회수'} ${it.sym} 브릿지 풀 ${nm(s)} 쪽 ${fmt(q)}개${p ? ` ($${fmt(q * p)})` : ''} · ${a}${b !== a ? ' → ' + b : ''}`; }
          else if (t0 === GT.fill) { const s = side(l.topics[1]); if (!s) continue; const q = Number(w[0]) / 10 ** dec(s), p = pxs(s); m = `💧 FillPool ${it.sym} ${nm(s)} 쪽 ${fmt(q)}개${p ? ` ($${fmt(q * p)})` : ''}`; }
          else if (t0 === GT.st) { const s = side(l.topics[1]); if (!s) continue; m = `⚙️ ${it.sym} 브릿지 ${nm(s)} 쪽 자산 ${BigInt(l.topics[2] || '0x0') ? '켜짐' : '꺼짐'}`; }
          else if (t0 === GT.pause || t0 === GT.unpause) m = t0 === GT.pause ? `⏸ ${it.sym} 브릿지 풀 일시 정지` : `▶️ ${it.sym} 브릿지 풀 정지 풀림`;
          if (m && await once(env, 'gl:' + l.transactionHash + l.logIndex, 7 * 24 * 60)) out.push({ t: m, p: 'gap' }); } }
      if (head && head !== ST._blk) { if ((lg.r || []).length) dirty = true; ST._blk = head; } } }
  /* 거래소 체인별 입출금: 10분마다 한 토큰씩 돌아가며 (요청 3개) */
  if (snap) { const it = L[Math.floor(min / 10) % L.length], st = ST[it.id] = ST[it.id] || { h: [] };
    try { const { o, ok } = await gcex(it.sym), prev = st.cex && Object.values(st.cex).every(v => v && typeof v === 'object') ? st.cex : null, bit = (v, i) => v[i] === '1' ? '열림' : '막힘';
      if (prev) for (const [k, c] of Object.entries(o)) { const p = prev[k], x = k.split('|')[0], lab = `${x} ${c.ch ? GCN[c.ch] + (GCN[c.ch].toLowerCase() !== String(c.n).toLowerCase() ? ` (${c.n})` : '') : c.n}`;
        if (!p) { if (Object.keys(prev).some(q => q.startsWith(x + '|'))) out.push({ t: `🏦 ${it.sym} ${lab} 새 체인 · 입금 ${bit(c.v, 0)} · 출금 ${bit(c.v, 1)}`, p: 'gap' }); continue; }
        if (p.v !== c.v) out.push({ t: `🏦 ${it.sym} ${lab} 입금 ${p.v[0] !== c.v[0] ? bit(p.v, 0) + '→' + bit(c.v, 0) : bit(c.v, 0)} · 출금 ${p.v[1] !== c.v[1] ? bit(p.v, 1) + '→' + bit(c.v, 1) : bit(c.v, 1)}`, p: 'gap' }); }
      const nx = {}; for (const [k, v] of Object.entries(prev || {})) if (!ok.has(k.split('|')[0])) nx[k] = v; st.cex = Object.assign(nx, o); dirty = true;
    } catch (e) { errs.push('gap 거래소 ' + it.sym + ' ' + e.message); } }
  if (dirty && !env.DRY) await env.STATE.put('gapst', JSON.stringify(ST));
}

/* ---- 막힌 거래소 갭이 열리면 알림 (2026-12-17): 사이트 '갭 찾기 → 거래소끼리'에서 "열리면 알림"으로 /cxw 에 올린 목록(앞의 6개).
   무료 플랜은 실행당 바깥 요청이 50개라, 체인 갭이 쉬는 홀수 분에만 두 개씩 돌아가며 봐요 (실행당 바깥 요청 많아야 10개).
   키 없이 보이는 입출금 상태(게이트·빗썸·비트겟·쿠코인)로 사이트와 같은 방식으로 길을 판단하고(싼 곳 출금 + 비싼 곳 입금이 같은 체인),
   막혔던 길이 열리면 그때 가격 차와 함께, 다시 막히면 한 번 더 알려요. 상태를 못 읽은 회차는 건너뛰어요(잘못된 "열림" 방지).
   KV는 상태가 바뀔 때만 써요 ---- */
const XNM = { binance: '바이낸스', okx: 'OKX', bybit: 'Bybit', gate: '게이트', bitget: '비트겟', kucoin: '쿠코인', upbit: '업비트', bithumb: '빗썸' };
const BGX = 'https://api.bitget.com/api/v2/spot', KCX = 'https://api.kucoin.com/api';
/* 체인 열쇠: 아는 체인은 gcanon, 코인 자기 체인은 native, 나머지는 소문자 이름 (사이트의 ckey와 같아요) */
const xkey = (n, sym) => { const c = gcanon(n); if (c) return c; const s = String(n || '').toLowerCase().replace(/[^a-z0-9]/g, ''), b = String(sym || '').toLowerCase();
  return !s || s === b || s === b + 'chain' || s === b + 'mainnet' || s === b + 'network' ? 'native' : s; };
const xtru = v => v === true || v === 'true' || v === 1 || v === '1';
/* 체인별 [{k, n, d 입금, w 출금}]. 키가 있어야 보이는 곳(바이낸스·OKX·Bybit·업비트)은 null */
async function xStatus(x, s) {
  if (x === 'gate') { REQN++; const r = await fetch(`https://api.gateio.ws/api/v4/spot/currencies/${s}`, { headers: UA }); if (r.status === 400 || r.status === 404) return []; if (!r.ok) throw new Error('게이트 HTTP ' + r.status);
    const d = await r.json(); return (d.chains || []).map(c => ({ k: xkey(c.name, s), n: c.name, d: !c.deposit_disabled, w: !c.withdraw_disabled })); }
  if (x === 'bithumb') { const d = await j(`https://api.bithumb.com/public/assetsstatus/multichain/${s}`); if (d.status && d.status !== '0000') return [];
    return [].concat(d.data || []).map(c => ({ k: xkey(c.net_type, s), n: c.net_type, d: c.deposit_status == 1, w: c.withdrawal_status == 1 })); }
  if (x === 'kucoin') { const d = await j(`${KCX}/v3/currencies/${s}`); if (d.code !== '200000') return [];
    return (d.data?.chains || []).map(c => ({ k: gcanon(c.chainId) || xkey(c.chainName, s), n: c.chainName, d: !!c.isDepositEnabled, w: !!c.isWithdrawEnabled })); }
  if (x === 'bitget') { const d = await j(`${BGX}/public/coins?coin=${s}`); if (d.code !== '00000') throw new Error('비트겟 ' + (d.msg || '응답 오류'));
    const c = (d.data || []).find(y => String(y.coin).toUpperCase() === s); return (c?.chains || []).map(h => ({ k: xkey(h.chain, s), n: h.chain, d: xtru(h.rechargeable), w: xtru(h.withdrawable) })); }
  return null; }
/* 살 값(싼 곳 매도 호가)과 팔 값(비싼 곳 매수 호가). 업비트·빗썸은 최근 체결가를 그 거래소의 테더 원화 가격으로 나눠요 */
async function xPrice(x, s) { const bk = (b, a) => ({ buy: a > 0 ? a : null, sell: b > 0 ? b : null });
  if (x === 'binance') { const d = await j(`https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${s}USDT`); return bk(+d.bidPrice, +d.askPrice); }
  if (x === 'okx') { const t = (await j(`https://www.okx.com/api/v5/market/ticker?instId=${s}-USDT`)).data?.[0]; if (!t) throw new Error('OKX 마켓 없음'); return bk(+t.bidPx, +t.askPx); }
  if (x === 'bybit') { const t = (await j(`https://api.bybit.com/v5/market/tickers?category=spot&symbol=${s}USDT`)).result?.list?.[0]; if (!t) throw new Error('Bybit 마켓 없음'); return bk(+t.bid1Price, +t.ask1Price); }
  if (x === 'gate') { const t = (await j(`https://api.gateio.ws/api/v4/spot/tickers?currency_pair=${s}_USDT`))[0]; if (!t) throw new Error('게이트 마켓 없음'); return bk(+t.highest_bid, +t.lowest_ask); }
  if (x === 'bitget') { const t = (await j(`${BGX}/market/tickers?symbol=${s}USDT`)).data?.[0]; if (!t) throw new Error('비트겟 마켓 없음'); return bk(+t.bidPr, +t.askPr); }
  if (x === 'kucoin') { const t = (await j(`${KCX}/v1/market/orderbook/level1?symbol=${s}-USDT`)).data; if (!t) throw new Error('쿠코인 마켓 없음'); return bk(+t.bestBid, +t.bestAsk); }
  if (x === 'upbit') { const d = await j(`https://api.upbit.com/v1/ticker?markets=KRW-USDT,KRW-${s}`), u = d.find(y => y.market === 'KRW-USDT')?.trade_price, t = d.find(y => y.market === 'KRW-' + s);
    if (!(u > 0) || !t) throw new Error('업비트 마켓 없음'); const p = t.trade_price / u; return { buy: p, sell: p, last: 1 }; }
  if (x === 'bithumb') { const [a, b] = await Promise.all([j(`https://api.bithumb.com/public/ticker/${s}_KRW`), j('https://api.bithumb.com/public/ticker/USDT_KRW')]), v = +a.data?.closing_price, u = +b.data?.closing_price;
    if (!(u > 0) || !(v > 0)) throw new Error('빗썸 마켓 없음'); const p = v / u; return { buy: p, sell: p, last: 1 }; }
  throw new Error('모르는 거래소 ' + x); }
/* 길: open(같은 체인으로 출금·입금 다 열림) · half(한쪽만 보이는데 그쪽은 열림) · shut(보이는 쪽이 막힘) · unk */
function xRoute(it, sc, sx) { const lab = c => GCN[c.k] || (c.k === 'native' ? it.s + ' 체인' : c.n);
  if (!sc && !sx) return { st: 'unk' };
  if (sc && sx) { const on = []; for (const a of sc) { if (!a.w) continue; if (sx.some(y => y.k === a.k && y.d)) on.push(lab(a)); }
    return on.length ? { st: 'open', on: [...new Set(on)] } : { st: 'shut' }; }
  if (sc) { const w = sc.filter(c => c.w); return w.length ? { st: 'half', on: [...new Set(w.map(lab))], side: XNM[it.c] + ' 출금', other: XNM[it.x] + ' 입금' } : { st: 'shut' }; }
  const d = sx.filter(c => c.d); return d.length ? { st: 'half', on: [...new Set(d.map(lab))], side: XNM[it.x] + ' 입금', other: XNM[it.c] + ' 출금' } : { st: 'shut' }; }
const xp = v => v >= 1 ? v.toFixed(4) : v >= 1e-4 ? v.toPrecision(4) : v.toFixed(12).replace(/0+$/, '');
async function checkCxw(env, cfg, out, errs) {
  if (!env.STATE || cfg.cxw === false) return; const now = Date.now(), min = Math.floor(now / 60e3); if (!env.FORCE_CXW && min % 2 === 0) return;
  const L = JSON.parse(await env.STATE.get('cxw') || '[]').filter(it => it && it.id && it.s && XNM[it.c] && XNM[it.x]).slice(0, 6); if (L.length) return cxwRun(env, cfg, out, errs, L, now, min); }
async function cxwRun(env, cfg, out, errs, L, now, min) {
  const ST = JSON.parse(await env.STATE.get('cxwst') || '{}'); let dirty = false;
  for (const k of Object.keys(ST)) if (!L.find(it => it.id === k)) { delete ST[k]; dirty = true; } // 목록에서 빠진 것
  const N = Math.max(1, Math.min(6, +cfg.cxwN || 2)), chunks = Math.ceil(L.length / N), ci = Math.floor(min / 2) % chunks, part = env.FORCE_CXW ? L : L.slice(ci * N, ci * N + N);
  const SC = new Map(), PC = new Map(), once_ = (M, k, f) => { if (!M.has(k)) M.set(k, f().then(v => ({ v }), e => ({ e: e.message }))); return M.get(k); };
  for (const it of part) { try {
    const s = String(it.s).toUpperCase(), [a, b] = await Promise.all([once_(SC, it.c + '|' + s, () => xStatus(it.c, s)), once_(SC, it.x + '|' + s, () => xStatus(it.x, s))]);
    if (a.e || b.e) { errs.push(`cxw ${s} 상태 ${a.e || b.e}`); continue; } // 못 읽은 회차는 건너뜀
    const r = xRoute(it, a.v, b.v), o = ST[it.id], prev = o ? o.st : it.st0 === 'shut' ? 'shut' : null;
    if (prev && prev !== r.st) {
      const [pc, px] = await Promise.all([once_(PC, it.c + '|' + s, () => xPrice(it.c, s)), once_(PC, it.x + '|' + s, () => xPrice(it.x, s))]);
      const C = XNM[it.c], X = XNM[it.x], g = pc.v?.buy > 0 && px.v?.sell > 0 ? (px.v.sell / pc.v.buy - 1) * 100 : null;
      const gt = g == null ? '지금 가격 차는 못 읽었어요' : `지금 가격 차 ${g >= 0 ? '+' : ''}${g.toFixed(1)}% (${C} $${xp(pc.v.buy)} → ${X} $${xp(px.v.sell)}${pc.v.last || px.v.last ? ', 원화 마켓은 최근 체결가' : ''})`;
      if (r.st === 'open') out.push({ t: `🔓 ${s} ${C}→${X} 길이 열렸어요 (${r.on.join('·')}) · ${gt}`, k: 'go', p: 'cex' });
      else if (r.st === 'half' && prev === 'shut') out.push({ t: `🔓 ${s} ${r.side}이 열렸어요 (${r.on.join('·')}) · ${r.other}은 키 없이 못 봐요 · ${gt}`, k: 'go', p: 'cex' });
      else if (r.st === 'shut') out.push({ t: `🔒 ${s} ${C}→${X} 길이 다시 막혔어요 · ${gt}`, p: 'cex' }); }
    if (prev !== r.st) { ST[it.id] = { st: r.st, t: now }; dirty = true; }
  } catch (e) { errs.push('cxw ' + it.s + ' ' + e.message); } }
  if (dirty && !env.DRY) await env.STATE.put('cxwst', JSON.stringify(ST));
}

/* ---- 거래소 중계 /cx (쿠코인·비트겟): 브라우저에서 CORS로 막힌 공개 API를 대신 읽어 줌. SITE_KEY 필요 ---- */
const KC = 'https://api.kucoin.com/api';
const kj = u => fetch(u, { headers: UA }).then(r => r.json()).catch(() => null);
async function kcOne(sym) { const [c, t] = await Promise.all([kj(`${KC}/v3/currencies/${sym}`), kj(`${KC}/v1/market/orderbook/level1?symbol=${sym}-USDT`)]);
  if (!c) throw new Error('쿠코인 응답 없음'); const ch = c.code === '200000' ? c.data?.chains || [] : [];
  return { listed: ch.length > 0, chains: ch.map(h => ({ chainName: h.chainName, chainId: h.chainId, isDepositEnabled: !!h.isDepositEnabled, isWithdrawEnabled: !!h.isWithdrawEnabled, contractAddress: h.contractAddress || '' })),
    price: t?.data?.price ?? null, bid: t?.data?.bestBid ?? null, ask: t?.data?.bestAsk ?? null }; }
/* 6번째 = 출금 수수료(코인 개수, 쿠코인은 최소 수수료), 7번째 = 출금량에 붙는 비율 (사이트 '갭 찾기' 실제 호가 계산용, 2026-12-17) */
const fee = v => v == null || v === '' || !isFinite(+v) || +v < 0 ? null : +v;
async function kcAll() { const c = await kj(`${KC}/v3/currencies`); if (!c || c.code !== '200000') throw new Error('쿠코인 목록 응답 없음');
  return { t: Date.now(), all: (c.data || []).filter(x => (x.chains || []).length).map(x => [x.currency, x.chains.map(h => [h.chainName, h.chainId, h.isDepositEnabled ? 1 : 0, h.isWithdrawEnabled ? 1 : 0, h.contractAddress || '', fee(h.withdrawalMinFee ?? h.withdrawMinFee), fee(h.withdrawFeeRate)])]) }; }
const BG = 'https://api.bitget.com/api/v2/spot';
const tru = v => v === true || v === 'true' ? 1 : 0;
async function bgAll() { const c = await kj(`${BG}/public/coins`); if (!c || c.code !== '00000') throw new Error('비트겟 목록 응답 없음');
  return { t: Date.now(), all: (c.data || []).filter(x => (x.chains || []).length).map(x => [x.coin, x.chains.map(h => [h.chain, h.chain, tru(h.rechargeable), tru(h.withdrawable), h.contractAddress || '', fee(h.withdrawFee), fee(h.extraWithdrawFee)])]) }; }
async function bgTickers() { const c = await kj(`${BG}/market/tickers`); if (!c || c.code !== '00000') throw new Error('비트겟 시세 응답 없음');
  return { t: Date.now(), tk: (c.data || []).filter(x => /USDT$/.test(x.symbol || '') && +x.lastPr > 0).map(x => [x.symbol.slice(0, -4), +x.lastPr, +x.bidPr || null, +x.askPr || null, +x.usdtVolume || +x.quoteVolume || 0]) }; }
/* 호가창 (위에서 100단계): { t, a 매도 [[가격, 수량]], b 매수 } */
const bookOf = d => ({ a: (d.asks || []).map(r => [+r[0], +r[1]]), b: (d.bids || []).map(r => [+r[0], +r[1]]) });
async function kcBook(sym) { const c = await kj(`${KC}/v1/market/orderbook/level2_100?symbol=${sym}-USDT`); if (!c || c.code !== '200000' || !c.data) throw new Error('쿠코인 호가 응답 없음 ' + (c?.msg || ''));
  return { t: +c.data.time || Date.now(), ...bookOf(c.data) }; }
async function bgBook(sym) { const c = await kj(`${BG}/market/orderbook?symbol=${sym}USDT&type=step0&limit=100`); if (!c || c.code !== '00000' || !c.data) throw new Error('비트겟 호가 응답 없음 ' + (c?.msg || ''));
  return { t: +c.data.ts || Date.now(), ...bookOf(c.data) }; }
async function kcTickers() { const c = await kj(`${KC}/v1/market/allTickers`); if (!c || c.code !== '200000') throw new Error('쿠코인 시세 응답 없음');
  return { t: c.data?.time || Date.now(), tk: (c.data?.ticker || []).filter(x => x.symbol?.endsWith('-USDT') && +x.last > 0).map(x => [x.symbol.slice(0, -5), +x.last, +x.buy || null, +x.sell || null, +x.volValue || 0]) }; }

/* ---- 투매 반등 (v3.3, 2026-12-22): 과매도 반등 페이지·트레이딩뷰 '몽타 올인원 v3.3'과 같은 규칙으로, 사이트를 닫아도 A+(매매 후보)를 텔레그램으로 알림.
   · 시세는 위 '시세 받는 곳' 순서로 받음 (워커는 MEXC부터, 사이트 미리보기는 바이낸스)
   · 평소: 15분봉이 마감되는 분(매시 0·15·30·45분)에 비트코인 봉 2개만 받아 시장 투매(24시간 −7% 이하 또는 마감 4시간 RSI 25 이하)를 확인
   · 투매 중(최근 2시간 안에 한 번이라도 켜짐):
     ① 4시간봉이 바뀌면 마감 뒤 5분부터 거래대금 상위 120종목의 4시간봉을 14개씩 나눠 받아, 4시간 RSI 35 이하·7일 −15% 이하인 후보를 KV에 적음
     ② 15분봉 마감 뒤 0~4분에 후보의 15분봉을 20개씩 받아 신호를 확인. 4시간 RSI 조건은 다음 4시간봉까지 그대로라, 이미 채운 후보만 7일 −25% 이하인 코인부터 거래대금 순으로 봄
        (늦게 들어갈수록 검증 수익이 줄어서, 될 만한 코인을 앞에 둠. 4시간봉이 함께 마감된 봉이면 후보 전부를 4시간봉과 같이 10개씩)
        A+ = 시장 투매 2시간 이상 + 4시간 RSI 30 이하이고 그 전 4시간봉보다 3 이상 하락 + 7일 −25% 이하 + 양봉·직전 봉 고가 돌파·직전 봉 RSI 30 이하 + 몸통 ATR 이상 + 저점 직후(최근 48봉 최저가가 0~1봉 전)
        A(참고) = 4시간 RSI 급락만 빠진 신호. 검증 성적이 낮아서 CONFIG에 flushA:true일 때만 알림. B(초입·약한 캔들·늦은 신호)는 알리지 않음
     손절 = 최근 48봉 저점에서 ATR 0.1배 아래(종가와는 최소 ATR 0.8배), 익절 = ATR 6배, 최대 24시간. CONFIG에 flushRisk(1회 손실 한도, 달러)가 있으면 물량도 계산해 줌
     v3.3: 비트코인 24시간 하락이 최근 30일 하루 변동(표준편차)의 2배 이상이거나 비트코인 4시간 RSI가 25 이하일 때만 알림.
        하루 변동이 큰 장(2018년)에서는 −7%가 흔해서 반등이 약했음. 2017~2019년 시험에서 빠진 신호 74건은 평균 −0.63R, 2020~2026년에는 298건 중 1건만 빠짐
     ③ A+가 나올 수 있게 되는 때(투매 2시간째)에 후보 목록과 함께 준비하라고 한 번 알림
   · 알린 신호는 KV fldue:<봉>:<분>에 적어 두고, 24시간 뒤 손절·익절에 닿았는지 확인해 결과를 알림 (siglog에 k:'flush-end')
   · 무료 플랜은 한 번 실행에 요청 50개까지라, 투매 확인은 한 분에 22개를 넘지 않게 나누고, 10개 넘게 쓴 분에는 급등 준비·시장 훑기를 한 번 쉼 (체인 갭·거래소 길 감시·텔레그램 보내기 몫을 남김. 지갑을 많이 감시하면 한 분에 받는 수가 줄어듦)
   · KV 쓰기는 투매가 켜지고 꺼질 때, 후보를 적을 때(4시간에 6번쯤), 알림을 보낼 때만. CONFIG에 flush:false면 끔
   · 거래대금 순위는 사이트처럼 코인 무기한 선물끼리만 매김 (금·은·주식·지수 선물은 뺌). 워커는 바이낸스에 있는 코인(BNC)을 MEXC 거래대금으로 줄 세움 ---- */
const FL = { GRET: -7, GRSI: 25, GMIN: 8, FR4: 30, FD7: -25, SBUF: .1, SMIN: .8, TP: 6, HOLD: 24, FRESH: 1, LOWN: 48, FAST: 3, GZ: 2, ZN: 180, TOP: 120, NR4: 35, ND7: -15, CE: 20, CS: 14, SHOW: 8 };
/* 레버리지 상한: 손절 폭에 25% 여유와 유지증거금 약 2%를 더해, 손절에 닿기 전에 청산되지 않을 만한 값으로 어림 (사이트 levCap과 같음) */
const flStop = (lo, c, a) => Math.min(lo - FL.SBUF * a, c - FL.SMIN * a), flLev = sp => Math.max(1, Math.floor(100 / (sp * 1.25 + 2)));
const M15 = 9e5, H4MS = 144e5;
/* 트레이딩뷰 ta.rsi / ta.atr 와 같은 방식(첫 값은 단순 평균, 이후 와일더 평활) — 사이트 과매도 반등 페이지와 같은 코드 */
function wrsi(c, n = 14) { const r = new Array(c.length).fill(NaN); let g = 0, l = 0; for (let i = 1; i < c.length; i++) { const d = c[i] - c[i - 1], G = d > 0 ? d : 0, L = d < 0 ? -d : 0;
  if (i <= n) { g += G; l += L; if (i < n) continue; g /= n; l /= n } else { g = (g * (n - 1) + G) / n; l = (l * (n - 1) + L) / n } r[i] = l === 0 ? 100 : g === 0 ? 0 : 100 - 100 / (1 + g / l) } return r }
function watr(h, l, c, n = 14) { const r = new Array(c.length).fill(NaN); let a = 0; for (let i = 0; i < c.length; i++) { const tr = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i];
  if (i < n) { a += tr; if (i === n - 1) { a /= n; r[i] = a } } else { a = (a * (n - 1) + tr) / n; r[i] = a } } return r }
/* 최근 30일 하루 변동(%): 마감 4시간봉으로 잰 24시간 로그 수익률 180개의 표준편차. 봉이 모자라면 NaN (사이트 dayVol과 같음) */
const dayVol = (c, p) => { if (p < FL.ZN + 5) return NaN; let s = 0, q = 0; for (let k = p - FL.ZN + 1; k <= p; k++) { const r = Math.log(c[k] / c[k - 6]); s += r; q += r * r } return Math.sqrt(Math.max(0, q / FL.ZN - (s / FL.ZN) ** 2)) * 100 };
const kcols = (K, now) => { K = (Array.isArray(K) ? K : []).filter(k => !now || +k[6] < now); const g = i => K.map(k => +k[i]); return { t: g(0), o: g(1), h: g(2), l: g(3), c: g(4), w: K.length ? K[0][6] - K[0][0] + 1 : 0 } };
const fpx = v => { if (v == null || !isFinite(v)) return '–'; const a = Math.abs(v); return a >= 1000 ? v.toFixed(1) : a >= 1 ? v.toFixed(3) : v.toPrecision(4) };
const kst = t => new Date(t + 9 * 36e5).toISOString().slice(11, 16);
/* 보낸 가격이 어느 거래소 것인지 (L = 거래소 열쇠). 바이낸스에서 받는 사이트에서는 빈 글 */
const srcNote = L => { L = [...new Set(L)].filter(k => XN[k]).map(k => XN[k]); return L.length ? ` 가격은 ${L.join('·')} 선물 값이라 쓰는 거래소와 조금 다를 수 있으니, 손절과 익절은 들어간 가격에서 %로 맞추세요.` : '' };
/* 시장 투매 게이트: 사이트 gateSeries와 같은 계산. 마지막 마감 15분봉 기준 켜짐 여부, 이번 투매가 시작된 봉부터의 봉 수(age) */
async function flushGate(now) {
  const [B, H] = await Promise.all([cols('BTCUSDT', '15m', 499, { need: 'c', now }), cols('BTCUSDT', '4h', 200, { need: 'c', now })]), end = (K, i) => K.t[i] + K.w - 1;
  const r4 = wrsi(H.c), n = B.c.length, ON = new Array(n).fill(0); let p4 = -1, lastOn = -1e9, start = -1, r24 = NaN, b4 = NaN;
  for (let i = 0; i < n; i++) { const t = end(B, i); while (p4 + 1 < H.t.length && end(H, p4 + 1) <= t) p4++;
    r24 = i >= 96 ? (B.c[i] / B.c[i - 96] - 1) * 100 : NaN; b4 = p4 >= 0 ? r4[p4] : NaN;
    if (r24 <= FL.GRET || b4 <= FL.GRSI) { if (i - lastOn > 96) start = i; lastOn = i; ON[i] = 1 } }
  const on = n > 0 && ON[n - 1] === 1; let recent = false; for (let i = Math.max(0, n - 8); i < n; i++) if (ON[i]) recent = true;
  /* big = 이번 낙폭이 평소 변동에 비해 큰가 (z = 24시간 수익률 ÷ 최근 30일 하루 변동). 변동을 못 구하면 막지 않음 */
  const vol = p4 >= 0 ? dayVol(H.c, p4) : NaN, z = r24 / vol, big = !(z > -FL.GZ) || b4 <= FL.GRSI;
  return { on, recent, age: on ? n - 1 - start : -1, start: on ? B.t[start] : null, r24, r4: b4, vol, z, big, ct: n ? end(B, n - 1) : 0 };
}
/* 코인의 마감 4시간봉 값: RSI, 직전 4시간봉 대비 RSI 변화, 7일(4시간봉 42개) 전 종가 */
async function flushH4(sym, now) { const H = await cols(sym, '4h', 99, { need: 'c', now }), r = wrsi(H.c), n = H.c.length;
  if (n < 44) return null; return { r4: r[n - 1], d4: r[n - 1] - r[n - 2], ref: H.c[n - 43], c4: H.c[n - 1], ct4: H.t[n - 1] + H.w - 1 } }
/* 목록(BNC)을 적어 둔 뒤에 생긴 코인: 그 뒤 Bybit에 상장된 코인 무기한 선물. 주식·원자재는 symbolType으로 거름. 투매 때만, 하루 한 번 받아 KV newcoin에 적음 */
async function newCoins(env, now) { let c = null; try { c = JSON.parse(await env.STATE.get('newcoin') || 'null') } catch (e) {} if (c && now - c.t < 24 * 36e5) return c.s;
  try { const s = []; for (const p of (await ask('bybit', `${BYU}/instruments-info?category=linear&limit=1000`, 1)).split('{"symbol":"').slice(1)) { const n = p.slice(0, p.indexOf('"')).replace(/USDT$/, '');
      if (+fld(p, 'launchTime') > BNC_AT && fld(p, 'contractType') === 'LinearPerpetual' && fld(p, 'status') === 'Trading' && fld(p, 'quoteCoin') === 'USDT' && /^(innovation)?$/.test(fld(p, 'symbolType') || '') && !BNM.has(bare(n))) s.push(n) }
    if (!env.DRY) await env.STATE.put('newcoin', JSON.stringify({ t: now, s })); return s } catch (e) { return c ? c.s : [] } }
const flatPx = (p, h, l) => p > .98 && p < 1.02 && l > 0 && (h - l) / l < .01; /* 달러에 묶인 코인 */
/* 거래대금 상위 120종목 (코인 무기한 선물만). 사이트는 바이낸스 시세와 거래소 정보, 워커는 MEXC(안 되면 Bybit) 전체 시세로 */
async function flushTop(env, now) { const L = [];
  if (SITE()) { const [I, T] = await Promise.all([j(`${FAPI}/fapi/v1/exchangeInfo`).catch(() => null), j(`${FAPI}/fapi/v1/ticker/24hr`)]), C = I && I.symbols.filter(x => x.underlyingType === 'COIN' && x.contractType === 'PERPETUAL' && x.status === 'TRADING').map(x => x.symbol), coin = C && C.length >= 100 ? new Set(C) : null;
    for (const x of T) if (/USDT$/.test(x.symbol) && !/_/.test(x.symbol) && (!coin || coin.has(x.symbol)) && now - x.closeTime < 6 * 36e5) L.push([x.symbol, +x.quoteVolume, +x.lastPrice, +x.highPrice, +x.lowPrice]) }
  else { let x = 'mexc', m; try { m = await bulk(x) } catch (e) { x = 'bybit'; m = await bulk(x) } const [q, h, l] = x === 'mexc' ? ['amount24', 'high24Price', 'lower24Price'] : ['turnover24h', 'highPrice24h', 'lowPrice24h'], z = x === 'mexc' ? '_USDT' : 'USDT';
    const T = []; for (const n of [...BNC, ...await newCoins(env, now)]) { const a = xname(x, n + 'USDT'), p = a && m.get(a[0] + z); if (p) T.push([n + 'USDT', +fld(p, q), p]) }
    for (const [s, v, p] of T.sort((a, b) => b[1] - a[1]).slice(0, FL.TOP + 40)) L.push([s, v, +fld(p, 'lastPrice'), +fld(p, h), +fld(p, l)]) } /* 뒤에서 빠질 몫(지수·달러 코인)까지 40개 더 */
  return L.filter(([s, , p, h, l]) => !/^(BTCDOM|DEFI|FOOTBALL|BLUEBIRD)USDT$/.test(s) && !STABLE_RE.test(s.replace(/USDT$/, '')) && !flatPx(p, h, l)).sort((a, b) => b[1] - a[1]).slice(0, FL.TOP).map(x => x[0]) }
/* 24시간 전에 알린 신호의 결과. 진입은 신호 다음 봉 시가, 손절·익절은 알린 값, 수수료 0.10%를 뺌. 한 봉에서 둘 다 닿으면 손절로 봄 */
function flushEnd(K, sl, tp) { const n = K.c.length; if (!n) return null; const e = K.o[0], z = (p, o) => { const pct = (p / e - 1) * 100 - .1; return { o, pct, R: pct / ((1 - sl / e) * 100) } };
  for (let i = 0; i < n; i++) { if (i > 0) { if (K.o[i] <= sl) return z(K.o[i], 's'); if (K.o[i] >= tp) return z(K.o[i], 't') } if (K.l[i] <= sl) return z(sl, 's'); if (K.h[i] >= tp) return z(tp, 't') }
  return z(K.c[n - 1], 'h') }
/* 신호 확인(0~4분)과 겹치지 않게 5~9분에 보고, 그때 못 돌았으면 10~14분에 한 번 더 봄 */
async function flushDue(env, now, bar, key, L, out) { await env.STATE.delete(key); const NM = { s: '손절', t: '익절', h: '24시간 지남' };
  const R = await Promise.all(L.map(async x => { try { return { ...x, r: flushEnd(await cols(x.s, '15m', 96, { from: bar, now }), x.sl, x.tp) } } catch (e) { return x } }));
  out.push({ t: `⏰ 어제 ${kst(bar)} 투매 반등 신호의 24시간 결과 (수수료 뺌)\n${R.map(x => `${x.b}${x.g === 'A+' ? '' : ' (A 참고)'} ${x.r ? `${x.r.pct > 0 ? '+' : ''}${x.r.pct.toFixed(1)}% ${NM[x.r.o]}` : '24시간 지남'}`).join(' · ')}${R.some(x => !x.r || x.r.o === 'h') ? '\n24시간이 지난 코인을 아직 들고 있다면 정리할 시간이에요. 더 들고 가도 검증 성적은 나아지지 않았어요.' : ''}`, k: R.some(x => !x.r || x.r.o === 'h') ? 'go' : '', b: R.map(x => x.b), p: 'os' });
  for (const x of R) if (x.r) logEv({ k: 'flush-end', g: x.g, b: x.b, s: x.s, bar, o: x.r.o, pct: r2(x.r.pct), R: r2(x.r.R) }); }
/* 할 일이 있는지만 봄. 큰 함수는 처음 부를 때 읽는 데도 CPU가 들어서(워커는 자주 새로 켜짐), 할 일이 없는 분에는 부르지 않음 */
async function checkFlush(env, cfg, out, errs) {
  if (cfg.flush === false || !env.STATE) return null;
  const now = Date.now(), m15 = env.DRY ? 0 : Math.floor(now / 60e3) % 15, R0 = REQN; let st = {}; try { st = JSON.parse(await env.STATE.get('flush') || '{}') } catch (e) {}
  if (m15 >= 5) { const bar = Math.floor(now / M15) * M15 - FL.HOLD * 36e5, key = 'fldue:' + bar + ':' + m15 % 5; let L = null; try { L = JSON.parse(await env.STATE.get(key) || 'null') } catch (e) {}
    if (Array.isArray(L) && L.length) await flushDue(env, now, bar, key, L, out); }
  return st.on || !m15 ? flushRun(env, cfg, out, errs, st, now, m15, R0) : { req: REQN - R0, gate: { on: false, cached: true } }; }
async function flushRun(env, cfg, out, errs, st, now, m15, R0) {
  const b4 = Math.floor(now / H4MS) * H4MS, all = env.SLICE === 'all', req = () => REQN - R0; let dirty = false, G = null; const res = { req: 0 };
  /* 한 분에 받을 코인 수: 실행당 요청 50개에서 다른 확인(지갑 주소·체인마다 1개, 김프 3개, 시세·알림선·체인 갭·거래소 길·텔레그램)이 쓸 몫을 남김. 보통 20개, 지갑을 많이 보거나 어제 신호의 결과를 받은 분에는 줄어듦 (최소 8개) */
  const bud = Math.max(8, Math.min(FL.CE, 32 - walN(cfg) - (cfg.kimp > 0 ? 3 : 0)) - req());
  const gate = async () => G || (G = await flushGate(now));
  if (m15 === 0 || (st.on && m15 <= 4)) { await gate();
    if (G.recent !== !!st.on) { st.on = G.recent; dirty = true; if (!G.recent) st.e = null; else if (!SITE()) await newCoins(env, now) } /* 새 코인 목록은 여기서 미리 (상위 목록을 만드는 분에는 전체 시세만 읽게) */
    if (G.on && G.age <= 4 && G.start && (env.DRY || await once(env, 'flg:' + G.start, 3 * 24 * 60))) {
      out.push({ t: `🌊 시장 투매 시작: 비트코인 24시간 ${G.r24.toFixed(1)}% · 4시간 RSI ${isFinite(G.r4) ? G.r4.toFixed(1) : '–'}\n첫 2시간의 반등은 검증에서 손실이라 알리지 않아요. 그 뒤 깊고 빠르게 빠진 코인에서 저점 직후 강한 반등 캔들(A+)이 나오는지 15분마다 확인해 알려요.${G.big ? '' : `\n다만 최근 한 달은 비트코인이 하루에 ${G.vol.toFixed(1)}%쯤 움직이는 게 보통이라, 이번 낙폭은 평소의 ${(-G.z).toFixed(1)}배예요. 2배를 넘을 때만 A+를 알려요.`}`, p: 'os' });
      logEv({ k: 'gate-on', b: 'BTC', s: 'BTCUSDT', r24: r2(G.r24), r4: r2(G.r4) }); } }
  res.gate = G ? { on: G.on, recent: G.recent, age: G.age, r24: r2(G.r24), r4: r2(G.r4), z: r2(G.z), big: G.big } : { on: !!st.on, cached: true };
  if (!st.on) { if (dirty && !env.DRY) await env.STATE.put('flush', JSON.stringify(st)); res.req = req(); return res; }
  return flushScan(env, cfg, out, errs, { st, now, m15, b4, all, bud, dirty, req, gate, G, res }); }
/* 투매 중: 후보 목록과 A+ 찾기 */
async function flushScan(env, cfg, out, errs, { st, now, m15, b4, all, bud, dirty, req, gate, G, res }) {
  /* ① 후보 목록: 4시간봉이 바뀌었으면 처음부터 다시 (15분봉 마감 뒤 5~14분에 나눠서, 미리보기는 한 번에 전부) */
  const E = st.e && st.e.b4 === b4 ? st.e : null, fresh = !!(E && E.i >= E.top.length);
  if ((m15 >= 5 || all) && !fresh) {
    const e = E || { b4, top: null, i: 0, near: [] }, made = !e.top; if (made) e.top = await flushTop(env, now);
    /* 상위 목록을 만든 분에는 전체 시세를 읽느라 CPU를 다 써서, 봉은 다음 분부터 14개씩. 다음 15분봉이 마감되기 전에 120개가 끝남 */
    const part = all ? e.top.slice(e.i) : made ? [] : e.top.slice(e.i, e.i + Math.min(bud, FL.CS)); res.made = made;
    const got = await Promise.all(part.map(s => flushH4(s, now).then(v => v && { s, ...v }).catch(() => undefined)));
    /* 거래소가 막히거나 끊겨 절반 넘게 못 받았으면 넘어가지 않고 다음 분에 다시 */
    if (got.filter(v => v === undefined).length * 2 <= part.length) e.i += part.length; else { errs.push('투매 후보 4시간봉을 절반 넘게 못 받음'); got.length = 0 }
    for (const v of got) if (v && v.r4 <= FL.NR4 && v.ref > 0 && (v.c4 / v.ref - 1) * 100 <= FL.ND7) e.near.push({ s: v.s, k: e.top.indexOf(v.s), r4: r2(v.r4), d4: r2(v.d4), d7: r2((v.c4 / v.ref - 1) * 100), ref: v.ref, ct4: v.ct4 });
    e.near.sort((a, b) => (a.d7 > FL.FD7) - (b.d7 > FL.FD7) || a.k - b.k); st.e = e; dirty = true; }
  /* ② 15분봉 신호: 마감 뒤 0~4분에 후보를 나눠 확인. 방금 마감된 봉이 4시간봉 마감과 겹치거나 후보 목록이 이전 4시간봉 것이면 4시간봉도 다시 받음 */
  if ((m15 <= 4 || all) && st.e && st.e.near.length) { G = await gate();
    const bar = Math.floor(now / M15) * M15, barCt = bar - 1, needH4 = bar % H4MS === 0 || st.e.b4 !== b4, per = needH4 ? Math.floor(bud / 2) : bud, wantA = cfg.flushA === true;
    const fast = st.e.near.filter(x => x.r4 <= FL.FR4 && x.d4 <= -FL.FAST), pool = needH4 ? st.e.near : wantA ? st.e.near.filter(x => x.r4 <= FL.FR4) : fast;
    const part = all ? pool : pool.slice(m15 * per, m15 * per + per), sig = [];
    /* ③ 다음 봉부터 A+가 나올 수 있으면 (투매 1시간 45분 이상) 후보와 함께 한 번 알림 */
    if (m15 === 0 && G.on && G.big && G.ct === barCt && G.age >= FL.GMIN - 1 && !needH4 && fast.length && (env.DRY || await once(env, 'flr:' + G.start, 3 * 24 * 60)))
      out.push({ t: `👀 투매 ${(G.age / 4).toFixed(1)}시간째, 이제 A+가 나올 수 있어요. 4시간 RSI가 급락한 후보 ${fast.length}개: ${fast.slice(0, 12).map(x => symBase(x.s)).join(', ')}${fast.length > 12 ? ' 등' : ''}\nA+ 알림이 오면 빨리 들어갈수록 좋아요. 검증에서 5분 늦으면 수익이 4분의 3, 15분 넘게 늦으면 3분의 2쯤으로 줄었어요. 1회 손실 한도와 동시에 들어갈 개수(검증은 3개)를 지금 정해 두세요.`, k: 'go', p: 'os' });
    if (G.on && G.big && G.ct === barCt && part.length) {
      await Promise.all(part.map(async x => { try {
        /* 봉 모양부터 보고, 맞는 코인만 나머지를 계산 (CPU 아끼기) */
        const K = await cols(x.s, '15m', 99, { now }), n = K.c.length, i = n - 1; if (n < 60 || K.t[i] + K.w - 1 !== barCt) return;
        const c = K.c[i], o = K.o[i]; if (!(c > o && c > K.h[i - 1])) return;
        const h = needH4 ? await flushH4(x.s, now) : x; if (!h || !(h.ref > 0)) return;
        const d7 = (c / h.ref - 1) * 100; if (!(h.r4 <= FL.FR4 && d7 <= FL.FD7 && wrsi(K.c)[i - 1] <= 30)) return;
        const A = watr(K.h, K.l, K.c); if (!(A[i] > 0)) return;
        let lo = Infinity, la = 0; for (let q = Math.max(0, i - FL.LOWN + 1); q <= i; q++) if (K.l[q] < lo) { lo = K.l[q]; la = i - q }
        const body = (c - o) / A[i], g = h.d4 <= -FL.FAST ? 'A+' : 'A'; if (!(body >= 1 && G.age >= FL.GMIN && la <= FL.FRESH) || (g === 'A' && !wantA)) return;
        const sl = flStop(lo, c, A[i]), tp = c + FL.TP * A[i];
        sig.push({ s: x.s, b: symBase(x.s), k: x.k ?? 999, g, c, sl, tp, sp: (1 - sl / c) * 100, up: (tp / c - 1) * 100, atr: A[i], d7, r4: h.r4, d4: h.d4, la, body });
      } catch (e) { errs.push('flush ' + x.s + ' ' + e.message) } }));
      if (sig.length && (env.DRY || await once(env, 'fls:' + bar + ':' + (all ? 'all' : m15), 180))) {
        sig.sort((a, b) => (a.g === 'A+' ? 0 : 1) - (b.g === 'A+' ? 0 : 1) || a.k - b.k);
        const lim = +cfg.flushRisk > 0 ? +cfg.flushRisk : 0, usd = v => '$' + (v >= 100 ? comma(v) : +v.toFixed(1)), show = sig.slice(0, FL.SHOW), rest = sig.slice(FL.SHOW);
        for (const x of show) out.push({ t: `🌊 투매 반등 ${x.g === 'A+' ? 'A+' : 'A (참고)'} ${x.b} · 종가 ${fpx(x.c)}\n손절 ${fpx(x.sl)} (−${x.sp.toFixed(1)}%) · 익절 ${fpx(x.tp)} (+${x.up.toFixed(1)}%) · 레버리지 ${flLev(x.sp)}배 이하${lim ? ` · 물량 약 ${usd(lim / ((x.sp + .1) / 100))} (손실 한도 ${usd(lim)})` : ''}\n7일 ${x.d7.toFixed(0)}% · 4시간 RSI ${x.r4.toFixed(1)} (${x.d4 > 0 ? '+' : ''}${x.d4.toFixed(1)})`, k: 'go', b: x.b, p: 'os' });
        for (const x of sig) logEv({ k: 'flush', g: x.g, b: x.b, s: x.s, p: x.c, sl: +x.sl.toPrecision(6), tp: +x.tp.toPrecision(6), atr: x.atr, d7: r2(x.d7), r4: r2(x.r4), d4: r2(x.d4), la: x.la, body: r2(x.body), ga: G.age, z: r2(G.z), bar });
        out.push({ t: `${rest.length ? `그 밖에 ${rest.length}개: ${rest.map(x => x.b + (x.g === 'A+' ? '' : '(A)')).join(', ')}\n` : ''}${kst(bar)} 마감 봉 신호 (거래대금 큰 순서). 다음 봉 시가 진입, 내일 ${kst(bar)}까지 정리 기준이에요. 손절 폭이 코인마다 다르니 물량은 손실 한도 ÷ 손절 폭으로 맞추세요. 검증 평균은 2020~2026년 +1.85R(승률 88%), 변동이 훨씬 컸던 2017~2019년 +0.77R(59%)이고 매수 권유가 아니에요.${srcNote(Object.keys(SRCS))}`, k: 'go', p: 'os' });
        if (!env.DRY) await env.STATE.put('fldue:' + bar + ':' + m15, JSON.stringify(show.map(x => ({ s: x.s, b: x.b, g: x.g, sl: x.sl, tp: x.tp }))), { expirationTtl: 26 * 3600 }); }
      res.sig = sig.length; } }
  if (dirty && !env.DRY) await env.STATE.put('flush', JSON.stringify(st));
  res.req = req(); res.near = st.e ? st.e.near.length : 0; res.fast = st.e ? st.e.near.filter(x => x.r4 <= FL.FR4 && x.d4 <= -FL.FAST).length : 0; res.scanned = st.e ? st.e.i + '/' + (st.e.top ? st.e.top.length : 0) : null; return res;
}

/* ---- 새 상장 되돌림 (v7 업비트, v10 빗썸과 새 손절 기준, 2026-12-23): 업비트나 빗썸에 원화 마켓이 새로 열리면, 첫 거래 30분 뒤에 선물 숏 후보로 손절·정리 시각과 함께 알림.
   · 근거: 2020-04~2026-12에 상장된 코인 중 그때 바이낸스 무기한 선물이 하루 넘게 있던 410건 (업비트 원화 137, 빗썸 원화 201, 바이낸스 현물 72. 시각은 모두 그 거래소의 실제 첫 거래. 한 건씩은 listing-data.js).
     같은 코인이 24시간 안에 다른 곳에 또 상장된 46건과, 지금은 원화 마켓에서 빠진 코인은 넣지 않음. 첫 거래 30분 뒤 숏, 손절 = 1시간 고점 1% 위(진입가에서 8~25%), 24시간 뒤 정리. 수수료 0.10%와 실제 펀딩비를 빼고 평균 +0.34R, 승률 62%
   · 우연인지: 같은 코인을 상장 7일 전, 7일 뒤, 14일 뒤에 똑같이 숏하면 1,157번 평균 0R, 승률 51%
   · 손절 기준: v9까지 쓰던 6시간 고점이면 +0.26R. 1시간 고점은 손절에 닿는 횟수가 조금 늘지만(21% → 25%) 폭이 좁아서 업비트·빗썸·바이낸스에서 모두 나았음 (30분~1시간 반은 결과가 거의 같음)
   · 시장 방향: 들고 있는 동안 ETH가 오르면 +0.08R, 내리면 +0.62R. 숏과 같은 금액만큼 ETH를 롱으로 같이 잡으면 +0.34R과 +0.36R로 같아지고 전체 평균은 +0.35R
   · 펀딩비 (v11): 숏이 낸 펀딩비를 정산될 때마다 더해서 6%를 넘으면 24시간이 안 됐어도 정리. 410건 중 12건이 그랬고, 그 정산 5분 뒤에 나왔다고 보면 12건의 합계가 −1.8R에서 +3.0R이 됨.
     5%면 +1.3R, 7~10%면 +2.8~4.5R 나아지고 4% 아래로는 나아지지 않음. Bybit 펀딩비로 보면 14건, +5.4R에서 +7.1R. 수가 적어서 드문 큰 손실을 막는 안전장치로만 봄 (위의 +0.34R은 이 기준을 넣기 전 값, 넣으면 +0.35R)
   · 들어가는 때: 첫 거래 10분 뒤 +0.37R, 1시간 뒤 +0.23R, 2시간 뒤 +0.17R. 들어갈 때와 나올 때 0.3%씩 불리하게 체결되면 +0.27R
   · 넣지 않은 곳: 코인베이스 118건 +0.16R(0.3%씩 불리하면 +0.08R), OKX 113건 0R. 바이낸스 선물이 없는 코인(Bybit 선물로 계산)은 업비트 16건 +0.04R, 빗썸 53건 +0.16R인데 가장 좋은 세 건을 빼면 둘 다 0 아래라 뺌
   · 바이낸스 현물 상장은 사이트에서만 봄 (바이낸스가 Cloudflare를 막음)
   · 6분마다 두 곳의 원화 마켓 목록(요청 2개)을 KV upk·btk와 비교해 새 코인을 찾고, 첫 1분봉으로 첫 거래 시각을 앎. 두 곳 모두 시작 5분 동안 매수를 막아서 첫 거래는 공지한 시각보다 보통 5분 늦고, 한두 시간 미뤄지기도 해서 공지 시각은 쓰지 않음
   · 같은 코인은 24시간에 한 번만, 먼저 알린 쪽으로. 숏 후보로 알린 코인이 다른 곳에도 상장되면 조심하라고 알림 (한 시간 넘게 지나 그렇게 된 12번 중 10번은 앞의 숏이 손절됨)
   · 선물이 없거나 하루가 안 된 코인, 달러 환산 가격과 3배 넘게 다른 코인(이름만 같은 다른 코인)은 뺌 (siglog에 k:'list-no'와 이유)
   · 사이트는 바이낸스 선물로, 워커(v8)는 Bybit, 없으면 MEXC 선물로 봄. Bybit가 막힌 분(미국 서버)이면 6분까지 다음 차례를 기다렸다가 MEXC로 계산. 결과는 신호를 낸 거래소 값으로 봄
   · 진행 상황은 KV upl에 두고 바뀔 때만 씀. KV는 1분쯤 옛 값을 줄 수 있어서 짝수 분에만 돎 (같은 알림을 두 번 보내지 않게)
   · 요청을 쓴 분에는 급등 준비를 한 번 쉼 (무료 플랜은 실행당 요청 50개). CONFIG에 list:false면 끔. 물량 계산은 flushRisk(1회 손실 한도)를 같이 씀
   · 사이트 '상장 되돌림' 페이지도 이 함수를 그대로 씀: env.LOCAL(1이면 분을 가리지 않음), env.LIST(목록을 새로 볼지), env.GET(요청 함수).
     사이트는 늦게 본 상장도 그때 봉으로 규칙대로 계산해 기록만 남김 (late: 1, 알림 없음)
   · 폰과 사이트는 보는 거래소가 달라서 같은 신호도 값이 다름. v15부터 사이트는 /open으로 워커의 진행 상황과 결과를 읽어 폰에 보낸 값을 그대로 씀 (ph: 1 = 폰에 보낸 신호, 2 = 결과까지 폰의 것).
     env.PH {list, burst}이면 사이트는 때가 되고 UL.PH분까지 폰을 기다렸다가 계산하고, ph가 붙은 신호는 펀딩비와 결과를 워커에 맡김 ---- */
const UX = ['bybit', 'mexc'], UL = { ENT: 30, LATE: 120, WAIT: 6, HI: 1, BUF: 1, MIN: 8, MAX: 25, HOLD: 24, PAY: 6, FEE: .1, HFEE: .13, BACK: 40, PH: 8 }, UPB = 'https://api.upbit.com/v1', BNS = 'https://data-api.binance.vision/api/v3', BNF = 'https://data.binance.vision/data/futures/um/daily/klines';
/* 상장을 보는 곳: n 이름, w 알림에 쓰는 말, k 목록을 두는 KV 이름, u 주소, p 과거 [건수, 승률 %, 평균 R] */
const LV = { up: { n: '업비트', w: '업비트 원화', k: 'upk', u: UPB, p: [137, 65, .38] }, bt: { n: '빗썸', w: '빗썸 원화', k: 'btk', u: 'https://api.bithumb.com/v1', p: [201, 62, .26] }, bn: { n: '바이낸스', w: '바이낸스 현물', k: 'bnk', p: [72, 60, .46] } };
const lvOf = x => LV[x.v] || LV.up, ulWhere = () => SITE() ? ['up', 'bt', 'bn'] : ['up', 'bt'], ulDull = b => STABLE_RE.test(b) || /^(PAXG|XAUT)$/.test(b); /* 달러·금에 묶인 코인 */
/* ---- 급등 되돌림 (v14, 2026-12-25): 조용하던 코인이 한 시간에 크게 오르며 거래가 터지면, 하루 안에 되돌리는 쪽을 숏 후보로 알림. 손절·정리·펀딩비 기준, 결과 계산과 기록은 위 상장 되돌림과 같은 코드(v: 'bu')
   · 신호: 마감된 1시간 봉이 앞 봉 종가보다 4% 넘게 오르고, 그 한 시간의 거래대금이 앞 168시간 평균의 30배와 400만 달러를 넘고, 그 앞 24시간에는 평균의 8배를 넘은 시간이 없을 때(처음 터진 시간만). 코인만, 주식·원자재는 뺌
   · 근거: 2020-02~2026-12 바이낸스 무기한 선물 541개 코인의 1,836건 (한 건씩은 burst-data.js). 봉 마감 5분 뒤에 숏이면 수수료 0.10%와 실제 펀딩비를 빼고 평균 +0.13R, 승률 56%, 해마다 플러스. 같은 코인을 아무 시각에나 똑같이 숏하면 −0.01R.
     규칙을 정할 때 쓰지 않은 2020~21년과 2026-12, 바이낸스 선물이 없던 현물 코인 459개에서도 같은 쪽이었음
   · 시장: 들고 있는 동안 ETH가 오르면 −0.06R, 내리면 +0.32R. 숏과 같은 금액만큼 ETH를 롱으로 같이 잡으면 +0.12R과 +0.11R로 같아짐
   · 약점: 한 건에 남는 폭이 작아서 들어갈 때와 나올 때 0.3%씩 불리하게 체결되면 +0.06R, 0.5%씩이면 +0.02R. 2026년 9~12월 181건은 −8R로, 넉 달씩 끊어 본 72번 가운데 가장 나빴음 (30분 뒤에 들어가면 +4R, 한 시간 뒤면 +24R)
   · 들어가는 때: 봉 마감 직후부터 한 시간까지 +0.12~0.14R로 비슷하고 두 시간 뒤면 +0.10R. 정리하는 때: 6시간 +0.05R, 12시간 +0.09R, 24~48시간 +0.13R
   · 넣지 않은 것(나아지지 않음): 미결제약정, 펀딩비, 롱숏 비율, 시장가 매수 비중, 위꼬리로 거르기, 익절, 더 오를 때까지 걸어 두고 기다리기, 저점이 깨질 때 들어가기
   · 워커는 Bybit 값으로 봄. 거래대금이 바이낸스의 5분의 1쯤이라 기준을 80만 달러로 낮춤. 최근 2년을 Bybit 값만으로 보면 1,026건, +0.13R, 승률 56%. 그중 62%만 바이낸스 값으로도 같은 시간에 나왔고, 한쪽에만 나온 신호도 성적은 비슷함
   · 매시 2분부터 짝수 분에, 그 시간을 다 볼 때까지(40분까지) 봄. 전체 시세 하나에서 24시간 거래대금이 한두 시간 전에 적어 둔 값(KV bus)의 1.5배를 넘은 코인만 1시간 봉을 받음 (과거 급등 290건 중 288건이 걸리고, 받을 코인은 한 시간에 1개꼴).
     Bybit가 막힌 분(미국 서버)이면 다음 짝수 분에 다시. CONFIG에 burst:false면 끔
   · 사이트 '급등 되돌림' 페이지(burst.html)는 바이낸스 값으로 최근 24시간을 훑고, 찾은 것을 env.BU로 넘겨서 같은 코드로 계산하고 기록함 ---- */
const BU = { R: 4, V: 30, P: 8, N: 168, Q: 4e6, QB: 8e5, ENT: 5, LATE: 60, SNAP: 1.5, TO: 40, MAX: 8 }, isBu = x => x.v === 'bu', ulT = x => isBu(x) ? BU : UL, ulN = x => isBu(x) ? '급등 되돌림' : '상장 되돌림';
LV.bu = { n: '급등', w: '급등', p: [1836, 56, .13] };
/* 1시간 봉 K{t c q}의 i번째 봉이 급등인지. q0 = 그 한 시간의 가장 적은 거래대금 */
const buHit = (K, i, q0 = BU.Q) => { const n = BU.N, q = K.q[i], r = (K.c[i] / K.c[i - 1] - 1) * 100; if (!(i >= n && r >= BU.R && q >= q0) || K.t[i] - K.t[i - n] !== n * 36e5) return null;
  let a = 0, x = 0; for (let k = i - n; k < i; k++) { a += K.q[k]; if (i - k <= 24 && K.q[k] > x) x = K.q[k] } a /= n; return q >= BU.V * a && x < BU.P * a ? { r1: r2(r), vh: Math.round(q / a) } : null };
/* 워커: 방금 끝난 한 시간에 터진 코인. KV bus = { h 다 본 시간, q 아직 봉을 못 본 코인, s 그때의 24시간 거래대금(천 달러) 두 번 치, 새것부터 } */
async function buFind(env, now, errs) { const H = 36e5, T = Math.floor(now / H) * H, was = await env.STATE.get('bus') || ''; if (was.startsWith(`{"h":${T},"q":[],`)) return null;
  let Z = null, m; try { Z = JSON.parse(was || 'null') } catch (e) {} Z = Z || { h: 0, q: [], s: [] }; try { m = await bulk('bybit') } catch (e) { return null }
  if (Z.h < T) { const V = {}, C = [], o = (Z.s.find(s => s.t <= T - H + 6e5 && s.t > T - 6 * H) || {}).v;
    for (const [sy, p] of m) { const v = Math.round(fld(p, 'turnover24h') / 1e3), n = v >= 200 && bnOf(sy); if (!n || ulDull(n)) continue; V[n] = v; if (v < BU.QB / 1e3) continue;
      const w = o ? v / (o[n] || 1) : fld(p, 'lastPrice') / fld(p, 'prevPrice1h') + .5; if (w >= BU.SNAP + (o ? 0 : .02)) C.push([w, n]) }
    Z = { h: T, q: C.sort((a, b) => b[0] - a[0]).slice(0, 24).map(x => x[1]), s: [{ t: now, v: V }, ...Z.s].slice(0, 2) } }
  const part = Z.q.slice(0, Math.max(1, Math.min(BU.MAX, REQ_MAX - REQN - 8))), B = []; Z.q = Z.q.slice(part.length);
  await Promise.all(part.map(async n => { try { const [y, f] = xname('bybit', n + 'USDT'), p = m.get(y + 'USDT'), K = p && await CANDLE.bybit(y, f, '1h', H, T - (BU.N + 1) * H, now, 'hcq'); if (!K) return;
    const i = K.t.indexOf(T - H), hit = buHit(K, i, BU.QB); if (!hit) return; const e = fld(p, 'lastPrice') * f; if (!(e > 0)) return;
    B.push({ x: { b: bare(n), v: 'bu', s: n + 'USDT', m: unit(n), t: now, st: T, f: 'bybit', ...hit }, c: { ...ulStop(e, Math.max(e, K.h[i], K.h[i + 1] || 0)), fr: fld(p, 'fundingRate') * 100, nf: +fld(p, 'nextFundingTime'), f: 'bybit' } }) } catch (e) { errs.push(`급등 ${n} ${e.message}`) } }));
  await env.STATE.put('bus', JSON.stringify(Z)); return B; }
const symUsd = v => '$' + fpx(v), pct1 = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1) + '%', sgR = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + 'R';
/* 지금 있는 코인 이름들. 바이낸스 현물은 어느 돈으로든 거래되던 코인이면 새 상장이 아님 */
const ulList = async (v, get) => v === 'bn' ? [...new Set((await get(BNS + '/ticker/price')).map(x => (/^(.+?)(USDT|USDC|FDUSD|BTC|ETH|BNB|TRY)$/.exec(x.symbol) || [])[1]).filter(Boolean))]
  : (await get(LV[v].u + '/market/all')).map(x => x.market).filter(m => m.startsWith('KRW-')).map(m => m.slice(4));
/* 거래 시작 시각: 1분봉이 200개면 새 상장이 아니라 이름만 바뀐 코인이거나 한참 지난 상장. 아직 봉이 없으면 기다림 (업비트는 404, 빗썸은 200에 오류 글, 바이낸스는 400) */
async function ulStart(b, get, v = 'up') { let K = null; try { K = await get(v === 'bn' ? `${BNS}/klines?symbol=${encodeURIComponent(b)}USDT&interval=1m&startTime=0&limit=1` : `${LV[v].u}/candles/minutes/1?market=KRW-${b}&count=200`) } catch (e) { if (!/ 40[04]/.test(e.message)) throw e }
  if (!Array.isArray(K) || !K.length) return { wait: 1 }; return v === 'bn' ? { st: +K[0][0] } : K.length >= 200 ? { old: 1 } : { st: Date.parse(K.at(-1).candle_date_time_utc + 'Z') } }
/* 사이트에서 늦게 본 원화 상장의 첫 거래: 일봉 → 시간봉 → 1분봉으로 좁힘. 일봉이 200개면 이름만 바뀐 코인. to는 업비트가 UTC, 빗썸이 한국 시각 */
async function ulFirst(b, get, v) { const kr = v === 'bt', q = async (p, n, t) => { const K = await get(`${LV[v].u}/candles/${p}?market=KRW-${b}&count=${n}${t ? '&to=' + new Date(t + (kr ? 9 * 36e5 : 0)).toISOString().slice(0, 19) + (kr ? '' : 'Z') : ''}`); return Array.isArray(K) && K.length ? { n: K.length, t: Date.parse(K.at(-1).candle_date_time_utc + 'Z') } : { n: 0 } };
  const D = await q('days', 200); if (!D.n || D.n >= 200) return {}; if (Date.now() - D.t > (UL.BACK + 1) * 864e5) return { st: D.t };
  const h = await q('minutes/60', 30, D.t + 26 * 36e5), m = h.n ? await q('minutes/1', 70, h.t + 65 * 6e4) : h; return m.n ? { st: m.t } : {} }
/* 선물 찾기: 1000배 표기, 업비트가 뒤에 2를 붙인 이름(MEME2 → MEME)까지. k = 선물 1개 가격이 코인 몇 개 값인지, u = 상장한 거래소의 달러 환산 가격, nb = 바이낸스 선물이 있는지 못 물어봄(워커만). at = 늦게 본 상장이면 그때 (사이트만) */
const ulNames = b => new Set([b, /^[A-Z]{2,}2$/.test(b) ? b.slice(0, -1) : b]), ulFar = (usd, p) => usd > 0 && (usd / p >= 3 || p / usd >= 3), ulLive = (H, at) => H.at(-1)[6] > (at || Date.now()) - 36e5 && H.slice(-4, -1).every(x => +x[5] > 0);
async function ulUsd(b, get, v) { if (v === 'bn') return +(await get(`${BNS}/ticker/price?symbol=${encodeURIComponent(b)}USDT`)).price;
  const T = await get(`${LV[v].u}/ticker?markets=KRW-USDT,KRW-${b}`), won = m => +(T.find(x => x.market === m) || {}).trade_price || 0; return won('KRW-' + b) / won('KRW-USDT') }
/* 바이낸스에 그 코인의 선물이 있으면 이름(1000PEPE 같은), 없으면 '', 못 물어보면 null. 워커는 바이낸스를 못 불러서 목록(BNC)을 보고, 목록을 적은 뒤에 생긴 코인은 바이낸스가 공개하는 하루치 봉 파일이 있는지로 앎.
   파일은 다음 날 10시(UTC)쯤 올라와서 36시간 전 날짜와 그 전날을 봄. 거래가 멈춘 선물은 파일이 작음 (460바이트쯤, 보통은 1,500) */
async function bnPerp(b) { const N = [...ulNames(b)], o = N.find(n => BNM.has(n)); if (o) return BNM.get(o); let bad = 0;
  for (const h of [36, 60]) for (const n of N) for (const m of ['', '1000', '1000000']) { const y = m + n + 'USDT'; try { REQN++; const r = await fetch(`${BNF}/${encodeURIComponent(y)}/1h/${encodeURIComponent(y)}-1h-${new Date(Date.now() - h * 36e5).toISOString().slice(0, 10)}.zip`, { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(8e3) });
    if (r.ok && +(r.headers.get('content-length') || 1e3) > 700) return m + n; if (!r.ok && r.status !== 404) bad = 1 } catch (e) { bad = 1 } if (bad) return null }
  return '' }
async function ulPerp(b, get, v = 'up', at = 0) { const N = [...ulNames(b)], bn = SITE() ? 0 : await bnPerp(b); if (bn === '') return { no: '바이낸스 선물이 없거나 열린 지 하루가 안 됨' };
  const usd = await ulUsd(b, get, v);
  if (!SITE()) { let no = 'Bybit·MEXC 선물 없음', bad = null;
    for (const n of bn ? [bn] : N) { const s = (bn || (BNM.get(n) || n)) + 'USDT', k = unit(s.slice(0, -4));
      for (const x of UX) try { const q = await ulQuote(s, x); if (!q) continue; if (ulFar(usd, q.p / k)) { no = '이름만 같은 다른 코인'; continue }
        const H = await candles(s, '1h', 26, 0, [x]); if (H.length < 26) no = '선물이 열린 지 하루가 안 됨'; else if (!ulLive(H)) no = '선물 거래가 멈춤'; else return { s, k, u: usd, nb: bn ? undefined : 1 } } catch (e) { bad = e } }
    if (bad) throw bad; /* 못 물어본 거래소에 있을 수 있으니 다음 차례에 다시 */ return { no } }
  const P = new Map((await get(`${FAPI}/fapi/v1/premiumIndex`)).map(x => [x.symbol, +x.markPrice])), from = at ? Math.floor(at / 36e5) * 36e5 - 25 * 36e5 : 0; let no = '바이낸스 선물 없음';
  for (const n of N) for (const k of [1, 1e3, 1e4, 1e6]) { const s = (k > 1 ? k : '') + n + 'USDT', p = P.get(s) / k; if (!(p > 0)) continue;
    if (ulFar(usd, p)) { no = '이름만 같은 다른 코인'; continue }
    const H = await candles(encodeURIComponent(s), '1h', 26, from, null, get); if (H.length < 26 || (at && +H[0][0] > from)) return { no: '선물이 열린 지 하루가 안 됨' };
    /* 정산이 끝난 옛 선물도 목록과 봉에 남아 있음 (가격은 멈추고 거래량 0) */
    if (!ulLive(H, at)) { no = '바이낸스 선물 거래가 멈춤'; continue }
    /* 바이낸스 현물에는 주식 토큰도 올라옴 */
    if (v === 'bn') { const q = ((await get(`${FAPI}/fapi/v1/exchangeInfo`)).symbols || []).find(x => x.symbol === s); if (q && q.underlyingType && q.underlyingType !== 'COIN') return { no: '코인이 아닌 종목' } }
    return { s, k } }
  return { no } }
/* 선물 하나의 지금 가격 p(바이낸스식 묶음 기준), 펀딩비 fr(%), 다음 정산 nf. 그 거래소에 없으면 null */
async function ulQuote(s, x) { const m = xname(x, s); if (!m) return null;
  if (x === 'bybit') { const q = (await ask(x, `${BYU}/tickers?category=linear&symbol=${xsym(x, m[0])}`)).result?.list?.[0]; return q ? { p: q.lastPrice * m[1], fr: q.fundingRate * 100, nf: +q.nextFundingTime } : null }
  const q = (await ask(x, `${MXU}/funding_rate/${xsym(x, m[0])}`)).data; return q ? { p: (q.fairPrice || q.idxPrice) * m[1], fr: q.fundingRate * 100, nf: +q.nextSettleTime } : null }
/* 들어간 뒤 t까지 정산된 펀딩비 [시각, %]를 오래된 것부터 (숏 기준이라 마이너스면 냄). 펀딩비는 그때 가격의 몫이라 진입가 e로 맞춤 (Bybit·MEXC는 그때 가격을 안 줘서 그대로) */
async function ulFund(x, t, get, k) { let L;
  if (SITE()) L = (await get(`${FAPI}/fapi/v1/fundingRate?symbol=${encodeURIComponent(x.s)}&startTime=${x.ta + 1}&endTime=${t}&limit=100`)).map(q => [+q.fundingTime, +q.fundingRate * ((+q.markPrice || x.e) / x.e)]);
  else { const m = xsym(k, xname(k, x.s)[0]); L = k === 'bybit' ? (await ask(k, `${BYU}/funding/history?category=linear&symbol=${m}&startTime=${x.ta}&endTime=${t}&limit=100`)).result.list.map(q => [+q.fundingRateTimestamp, +q.fundingRate])
    : (await ask(k, `${MXU}/funding_rate/history?symbol=${m}&page_num=1&page_size=100`)).data.resultList.map(q => [q.settleTime, q.fundingRate]) }
  return L.filter(q => q[0] > x.ta && q[0] <= t).map(q => [q[0], q[1] * 100]).sort((a, c) => a[0] - c[0]) }
/* t까지의 펀딩비 합, 낸 펀딩비가 UL.PAY를 넘은 정산 시각 (안 넘었으면 0) */
const ulSum = (L, t = Infinity) => L.reduce((a, q) => q[0] <= t ? a + q[1] : a, 0), ulPaid = L => { let f = 0; for (const [t, r] of L) if ((f += r) <= -UL.PAY) return t; return 0 };
/* 거래소를 차례로 시도. 기한(until) 전에 막히면 wait를 달아 던지고(다음 차례에 다시), 지나면 다음 거래소로 넘어감. fn이 null을 주면 그 거래소에는 없는 것 */
async function ulTry(L, until, fn) { let err = null; for (const x of new Set(L)) try { const r = await fn(x); if (r) return r } catch (e) { if (Date.now() < until) { e.wait = 1; throw e } err = e } throw err || new Error('선물 시세를 받지 못함') }
/* 손절: 고점 hi의 1% 위, 진입가 e에서 8~25% */
const ulStop = (e, hi) => { const sp = Math.min(UL.MAX, Math.max(UL.MIN, (hi * (1 + UL.BUF / 100) / e - 1) * 100)); return { e, hi, sp, sl: e * (1 + sp / 100), lev: flLev(sp) } };
/* 지금 가격 기준 손절과 펀딩비. 1시간 고점은 5분봉으로. f = 값을 받은 거래소(워커만) */
async function ulCalc(x, get, now) { const n = UL.HI * 12 + 2, [K, P, f] = SITE() ? await Promise.all([candles(encodeURIComponent(x.s), '5m', n, 0, null, get), get(`${FAPI}/fapi/v1/premiumIndex?symbol=${encodeURIComponent(x.s)}`).then(P => ({ fr: +P.lastFundingRate * 100, nf: +P.nextFundingTime }))])
    : await ulTry(UX, x.st + (UL.ENT + UL.WAIT) * 6e4, async f => { const q = await ulQuote(x.s, f); if (!q || ulFar(x.u, q.p / x.m)) return null; const K = await candles(x.s, '5m', n, 0, [f]); return K.length >= n - 2 && [K, q, f] });
  const e = +K.at(-1)[4]; let hi = 0; for (const k of K) if (+k[0] > now - UL.HI * 36e5 - 3e5) hi = Math.max(hi, +k[2]); return { ...ulStop(e, hi), fr: P.fr, nf: P.nf, f } }
/* 사이트에서 늦게 본 신호: 상장은 시작 30분 뒤, 급등은 봉 마감 5분 뒤 5분봉의 시가로 들어갔다고 보고 그때 값으로 계산 (과거 기록과 같은 방법) */
const ulAt = (st, ent = UL.ENT) => Math.ceil((st + ent * 6e4) / 3e5) * 3e5;
async function ulBack(x, get) { const n = UL.HI * 12 + 2, at = ulAt(x.st, ulT(x).ENT), K = await candles(encodeURIComponent(x.s), '5m', n, at - (n - 1) * 3e5, null, get), i = K.findIndex(k => +k[0] === at); if (i < 5) throw new Error('그때 봉이 없음');
  const e = +K[i][1]; let hi = e; for (const k of K.slice(0, i)) hi = Math.max(hi, +k[2]); return { ...ulStop(e, hi), at } }
/* 알린 뒤 24시간의 결과. 손절에 닿았으면(s) 손절가(갭이면 그 봉 시가), 낸 펀딩비가 UL.PAY를 넘었으면(f) 그 정산 5분 뒤 가격, 아니면(h) 24시간 뒤 가격. 수수료와 그동안의 펀딩비(숏은 마이너스면 냄)를 더함.
   now를 주면 지금까지만 봄 (펀딩비 때문에 바로 정리할 때. 5분 뒤 봉이 아직 없으면 지금 가격). h = 그동안 ETH가 움직인 %, Rh = 같은 금액만큼 ETH 롱을 같이 잡았을 때 (수수료와 펀딩비로 0.13%를 더 뺌) */
async function ulEnd(x, get, now = 0) { const n = Math.min(UL.HOLD * 12, now ? Math.ceil((now - x.ta) / 3e5) : Infinity), s = SITE() ? encodeURIComponent(x.s) : x.s, [K, k] = SITE() ? [await candles(s, '5m', n, x.ta, null, get)] : await ulTry([x.f || UX[0], ...UX], (now || x.ta + UL.HOLD * 36e5) + UL.WAIT * 6e4, async f => [await candles(s, '5m', n, x.ta, [f]), f]); if (!Array.isArray(K) || !K.length) return null;
  let m = K.length, t = +K[m - 1][6], p = +K[m - 1][4], o = 'h', F = null, h = NaN; try { F = await ulFund(x, t, get, k) } catch (e) {} const due = F ? ulPaid(F) : 0, tx = due ? Math.floor(due / 6e4) * 6e4 + 3e5 : Infinity; if (due && now) { o = 'f'; t = now }
  for (let i = 0; i < K.length; i++) { const op = +K[i][1]; if (+K[i][0] >= tx) { o = 'f'; p = op; t = +K[i][0]; m = i; break } if (op >= x.sl || +K[i][2] >= x.sl) { o = 's'; p = Math.max(x.sl, op); t = +K[i][6]; m = i + 1; break } }
  try { const Z = await candles('ETHUSDT', '5m', m, x.ta, k && [k], get); if (Z.length > m - 4) h = (Z.at(-1)[4] / Z[0][1] - 1) * 100 } catch (e) {}
  const f = F ? ulSum(F, t) : NaN, pct = (1 - p / x.e) * 100 - UL.FEE + (f || 0); return { p, t, o, f, pct, R: pct / x.sp, h, Rh: (pct + h - UL.HFEE) / x.sp, x: k } }
const ulFlag = x => isBu(x) ? '⚡' : x.v === 'bn' ? '🌐' : '🇰🇷', ulSoon = x => `${ulFlag(x)} ${lvOf(x).w} 상장: ${x.b} ${kst(x.st)} 거래 시작 · ${kst(x.st + UL.ENT * 6e4)}쯤 되돌림 숏 후보로 손절과 함께 다시 알려 드려요`,
  ulHint = { pay: `낸 펀딩비가 ${UL.PAY}%를 넘으면 24시간이 안 됐어도 지금 정리하는 기준이에요. 과거 410번 중 12번 그랬는데, 이때 정리하면 끝까지 들고 간 것보다 12번 합계가 4.8R 나았어요. 펀딩비는 거래소마다 달라요. 쓰는 거래소에서 낸 돈이 아직 ${UL.PAY}%가 안 되면 더 들고 있어도 돼요.`,
    bpay: `낸 펀딩비가 ${UL.PAY}%를 넘으면 24시간이 안 됐어도 지금 정리하는 기준이에요. 과거 1,836번 중 10번뿐일 만큼 드문 일이에요. 펀딩비는 거래소마다 달라요. 쓰는 거래소에서 낸 돈이 아직 ${UL.PAY}%가 안 되면 더 들고 있어도 돼요.`,
    bsig: '열 번에 네 번 넘게 지고, 한 번에 남는 폭이 작아서 여러 번 모아야 하는 신호예요. 물량을 꼭 맞추고, 되도록 지정가로 들어가세요. 시장이 오르는 날에는 지기 쉬우니 숏과 같은 금액만큼 ETH 선물을 롱으로 같이 잡고 같이 정리하세요. 매매 권유가 아니에요.',
    soon: '지금 따라 사지는 마세요. 과거 410번 가운데 71%가 시작 30분 뒤보다 24시간 뒤에 더 내려가 있었어요.', sig: '세 번에 한 번 넘게 지고, 질 때는 손절 폭만큼 잃으니 물량을 꼭 맞추세요. 시장이 오를까 걱정되면 숏과 같은 금액만큼 ETH 선물을 롱으로 같이 잡고 같이 정리하세요 (과거 410번에서 시장이 오른 날과 내린 날의 성적이 같아졌어요). 매매 권유가 아니에요.' };
const ulWarn = (x, v) => isBu(x) ? `⚠️ ${x.b}: 급등 되돌림 숏으로 알린 코인이 ${LV[v].n}에 새로 상장돼요.\n거래가 시작되면 다시 크게 뛸 수 있으니 손절을 꼭 확인하세요. 급등 뒤 6시간 안에 상장이 이어진 과거 76번은 승률이 47%로 평소(56%)보다 낮았어요.` : `⚠️ ${x.b}: ${lvOf(x).n} 상장 때 숏 후보로 알린 코인이 ${LV[v].n}에도 상장돼요.\n다시 크게 뛸 수 있으니 손절을 꼭 확인하세요. 한 시간 넘게 지나 다른 곳에도 상장된 과거 12번 중 10번은 앞의 숏이 손절됐어요. 아직 들고 있다면 손절을 기다리지 말고 먼저 정리하는 것도 방법이에요.`;
const ulPay = (x, r, now) => `💸 ${ulN(x)} 숏 ${x.b}: 들어간 뒤로 낸 펀딩비가 ${(-x.pf).toFixed(1)}%예요 (${XN[r.x] || '바이낸스'} 기준)\n${now - r.t < 6e5 ? '지금' : kst(r.t) + '에'} ${symUsd(r.p)}, 들어간 가격에서 ${pct1((r.p / x.e - 1) * 100)}. 수수료와 펀딩비까지 빼면 ${pct1(r.pct)} (손절 폭의 ${r.R > 0 ? '+' : r.R < 0 ? '−' : ''}${Math.abs(r.R).toFixed(1)}배)`;
const ulMsg = (x, c, cfg, now, two) => { const lim = +cfg.flushRisk > 0 ? +cfg.flushRisk : 0, q = lim / ((c.sp + UL.FEE) / 100), [pn, pw, pr] = lvOf(x).p;
  return `${ulFlag(x)} ${ulN(x)} 숏 후보 ${x.b} · 지금 ${symUsd(c.e)}${x.m > 1 ? ` (${x.s})` : ''}\n손절 ${symUsd(c.sl)} (+${c.sp.toFixed(1)}%) · 내일 ${kst(now)}에 정리(낸 펀딩비가 ${UL.PAY}%를 넘으면 그때) · 레버리지 ${c.lev}배 이하${lim ? ` · 물량 약 $${q >= 100 ? comma(q) : q.toFixed(1)} (손실 한도 $${lim})` : ''}\n${isBu(x) ? `${kst(x.st - 36e5)}~${kst(x.st)} 한 시간에 ${pct1(x.r1)}, 거래대금이 평소의 ${comma(x.vh)}배 · ${kst(x.st + BU.LATE * 6e4)}까지 들어가면 과거 성적이 비슷했어요\n` : `${lvOf(x).w} 거래 시작 ${Math.round((now - x.st) / 6e4)}분 뒤 · `}1시간 고점 대비 ${pct1((c.e / c.hi - 1) * 100)}${isFinite(c.fr) ? ` · 펀딩비 ${c.fr >= 0 ? '+' : '−'}${Math.abs(c.fr).toFixed(3)}% (다음 ${kst(c.nf)}${c.fr < 0 ? ', 숏이 내요' : ''})` : ''}\n과거 ${isBu(x) ? '급등' : lvOf(x).n + ' 상장'} ${comma(pn)}번: 승률 ${pw}%, 평균 ${sgR(pr)}${two ? '\n급등 되돌림 숏으로도 알린 코인이에요. 아직 들고 있다면 물량이 두 배가 되니 하나만 잡으세요.' : ''}${x.nb ? '\n바이낸스에 이 코인의 선물이 있는지 확인하지 못했어요. 없으면 건너뛰세요. 그런 상장은 과거에 남는 게 거의 없었어요.' : ''}` };
const ulDone = (x, r) => `⏰ 어제 ${kst(x.ta)} ${ulN(x)} 숏 ${x.b}의 결과: ${pct1(r.pct)} (수수료${isFinite(r.f) ? `와 펀딩비 ${pct1(r.f)}` : ''} 반영, 손절 폭의 ${r.R > 0 ? '+' : r.R < 0 ? '−' : ''}${Math.abs(r.R).toFixed(1)}배)\n${r.o === 's' ? `${r.t ? kst(r.t) + '에 ' : ''}손절에 닿았어요.` : r.o === 'f' ? `낸 펀딩비가 ${UL.PAY}%를 넘은 ${r.t ? kst(r.t) : '때'}에 정리한 값이에요. 아직 들고 있다면 정리할 시간이에요.` : '손절에 닿지 않고 24시간이 지났어요. 아직 들고 있다면 정리할 시간이에요.'}${isFinite(r.h) ? ` 그동안 ETH는 ${pct1(r.h)}라서, 같은 금액만큼 ETH 롱을 같이 잡았다면 ${pct1(r.Rh * x.sp)}였어요.` : ''}`;
async function checkListing(env, cfg, out, errs) {
  const on = cfg.list !== false, bu = cfg.burst !== false; if (!(on || bu) || !env.STATE || env.DRY) return 0;
  const now = Date.now(), min = Math.floor(now / 6e4), mh = min % 60; if (!env.LOCAL && min % 2) return 0;
  const list = on && (env.LOCAL ? !!env.LIST : min % 6 === 0); let L = [], B = null; try { L = JSON.parse(await env.STATE.get('upl') || '[]') } catch (e) {}
  /* 급등: 사이트는 화면이 찾아서 넘겨줌(env.BU). 워커는 급등락을 적는 분(5분마다)을 피해서 봄 */
  if (bu) B = env.LOCAL ? (env.BU || []).map(x => ({ x })) : mh >= 2 && mh <= BU.TO && min % 5 !== 4 ? await buFind(env, now, errs) : null;
  const n = list || L.length || (B && B.length) ? await listRun(env, cfg, out, errs, L, list, now, B || []) : 0; return n || (B && !env.LOCAL ? 1 : 0); }
async function listRun(env, cfg, out, errs, L, list, now, B = []) { const keep = [], DAY = UL.HOLD * 36e5; let req = 0, n = 0, dirty = false;
  const memo = new Map(), get = u => { if (memo.has(u)) return memo.get(u); req++; const r = (env.GET || j)(u); if (/premiumIndex$|exchangeInfo$/.test(u)) memo.set(u, r); return r }; /* 선물 전체 가격은 한 번만 받음 */
  const say = { soon: [], sig: [], bsig: [], warn: [], pay: [], bpay: [], end: [] }, tell = (k, x, t, dull) => say[k].push([t, x, dull]), left = x => L.some(y => y !== x && !y.ta && (y.b === x.b || !y.s || y.s === x.s)), drop = (x, why) => { dirty = true; logEv({ k: 'list-no', v: x.v, b: x.b, s: x.s, st: x.st, why }) };
  if (list) for (const v of ulWhere()) try { const key = LV[v].k, cur = await ulList(v, get), old = JSON.parse(await env.STATE.get(key) || 'null');
    if (cur.length > 100) { const S = new Set(old || cur), add = cur.filter(b => !S.has(b)); if (!old || add.length || cur.length !== old.length) await env.STATE.put(key, JSON.stringify(cur));
      /* 한꺼번에 7개 넘게 늘면 지난번 목록이 잘려 왔던 것으로 보고 넘어감. 사이트는 며칠 만에 열 수 있어서 30개까지 */
      if (add.length < (SITE() ? 31 : 7)) for (const b of add) if (!ulDull(b) && !L.some(x => x.b === b && (x.v || 'up') === v)) { const y = L.find(x => (ulNames(b).has(x.b) || ulNames(x.b).has(b)) && x.ta && !x.late && !x.o && now - x.ta < DAY); if (y) tell('warn', y, ulWarn(y, v)); L.push({ b, v, t: now }); dirty = true } } } catch (e) { errs.push(`${LV[v].n} 목록 ${e.message}`) }
  /* 24시간 안에 먼저 알린 같은 코인 */
  const twin = (x, at, s = x.s) => L.find(y => y !== x && isBu(y) === isBu(x) && (y.b === x.b || (s && y.s === s)) && y.ta && Math.abs(at - y.ta) < DAY), dup = y => `${lvOf(y).n} 상장 때 이미 ${y.late ? '기록한' : '알린'} 코인`;
  const back = async x => { const c = await ulBack(x, get); Object.assign(x, { late: 1, ta: c.at, e: c.e, sl: +c.sl.toPrecision(6), sp: r2(c.sp) }); dirty = true; logEv({ k: 'list', v: x.v, b: x.b, s: x.s, p: c.e, sl: x.sl, sp: x.sp, hi: c.hi, st: x.st, ta: c.at, late: 1, r1: x.r1, vh: x.vh }) };
  const open = (x, c) => { x.f = c.f; tell(isBu(x) ? 'bsig' : 'sig', x, ulMsg(x, c, cfg, now, !isBu(x) && L.some(y => isBu(y) && y.ta && !y.late && !y.o && y.s === x.s))); x.ta = now; x.e = c.e; x.sl = +c.sl.toPrecision(6); x.sp = r2(c.sp); x.hi = +c.hi.toPrecision(6); x.fr = Math.round(c.fr * 1e4) / 1e4; x.nf = c.nf; dirty = true;
    logEv({ k: 'list', v: x.v, b: x.b, s: x.s, p: c.e, sl: x.sl, sp: x.sp, hi: c.hi, fr: x.fr, st: x.st, ta: now, x: c.f, r1: x.r1, vh: x.vh }) };
  /* 새로 터진 코인. 같은 코인을 상장이나 앞의 급등으로 이미 보고 있으면 넘어감. 워커는 찾을 때 가격까지 알아서 바로 알림 */
  for (const { x, c } of B) if (!L.some(y => y.b === x.b || y.s === x.s)) { L.push(x); dirty = true; if (c) open(x, c) }
  for (const x of L) { if (cfg[isBu(x) ? 'burst' : 'list'] === false) { if (now - x.t < 2 * DAY) keep.push(x); else dirty = true; continue } /* 꺼 둔 알림 */ if (x.done) { if (left(x)) keep.push(x); else dirty = true; continue } if (n >= (SITE() ? 12 : 4)) { keep.push(x); continue } try {
    if (!x.st) { if (now - x.t > 3 * 864e5) { drop(x, '사흘 안에 거래가 시작되지 않음'); continue } if (!list) { keep.push(x); continue } n++;
      let z = await ulStart(x.b, get, x.v), at = 0; if (z.wait) { keep.push(x); continue }
      if (z.old || now - z.st > UL.LATE * 6e4) { if (!SITE()) { x.st = z.st; drop(x, x.w ? `2시간 안에 선물을 확인하지 못함 (${x.w})` : '거래가 시작된 지 2시간이 지나서 발견'); continue }
        if (z.old) z = await ulFirst(x.b, get, x.v); if (!z.st || now - z.st > UL.BACK * 864e5) { x.st = z.st; drop(x, '새 상장이 아니라 이름이 바뀌었거나 오래된 코인'); continue } at = ulAt(z.st) }
      const y = twin(x, at || z.st + UL.ENT * 6e4); if (y) { x.st = z.st; drop(x, dup(y)); continue }
      const f = await ulPerp(x.b, get, x.v, at); x.st = z.st; if (f.no) { drop(x, f.no); continue } const y2 = twin(x, at || z.st + UL.ENT * 6e4, f.s); if (y2) { drop(x, dup(y2)); continue } x.s = f.s; x.m = f.k; x.u = f.u; x.nb = f.nb; dirty = true; if (at) await back(x); else if (now < x.st + (UL.ENT - 3) * 6e4) tell('soon', x, ulSoon(x)) }
    if (!x.ta) { if (!isBu(x) && now < x.st + UL.ENT * 6e4 || env.PH && env.PH[isBu(x) ? 'burst' : 'list'] && x.v !== 'bn' && now < x.st + (ulT(x).ENT + UL.PH) * 6e4) { keep.push(x); continue } const y = twin(x, now); if (y) { drop(x, dup(y)); continue }
      if (now > x.st + ulT(x).LATE * 6e4) { if (!SITE()) { drop(x, '2시간 안에 가격을 받지 못함'); continue } n++; await back(x) }
      else { n++; open(x, await ulCalc(x, get, now)); keep.push(x); continue } }
    const ph = SITE() && x.ph, live = now < x.ta + DAY, hr = Math.floor((now - 3 * 6e4) / 36e5);
    /* 펀딩비 때문에 먼저 정리한 것(o)은 같은 코인을 24시간에 한 번만 보려고 그때까지 남겨 둠 */
    if (x.o) { if (live) keep.push(x); else { dirty = true; if (!isBu(x) && left(x)) keep.push({ ...x, done: 1 }) } continue }
    /* 사이트: 화면에 보여 주려고 손절에 닿았는지 5분마다 봐 둠 (fs = 닿은 시각, hk = 본 시각). 워커는 요청을 아끼려고 결과를 낼 때만 봄 */
    if (live && SITE() && !x.fs && !x.nb && now - (x.hk || 0) >= 3e5) { const K = await candles(encodeURIComponent(x.s), '5m', 300, x.hk ? x.hk - 6e5 : x.ta, null, get), k = K.find(k => +k[0] >= x.ta && +k[2] >= x.sl); x.hk = now; dirty = true; if (k) x.fs = Math.min(now, +k[6]) }
    /* 정산은 정각이고 내역은 조금 뒤에 나와서, 매시 3분이 지나면 한 번 들어간 뒤로 낸 펀딩비를 더해 봄 (pf, 확인한 시각 fh). 막히면 12분까지 다음 차례에 다시 */
    if (live) { if (x.fs || ph || hr * 36e5 <= x.ta || hr <= (x.fh || 0)) { keep.push(x); continue } n++;
      const F = SITE() ? await ulFund(x, now, get) : (await ulTry([x.f || UX[0], ...UX], hr * 36e5 + 12 * 6e4, async f => xname(f, x.s) && [await ulFund(x, now, get, f)]))[0];
      x.fh = hr; x.pf = r2(ulSum(F)); dirty = true; if (!ulPaid(F)) { keep.push(x); continue } } else if (ph && now < x.ta + DAY + 2 * UL.PH * 6e4) { keep.push(x); continue } else n++;
    const r = await ulEnd(x, get, live ? now : 0); dirty = true; if (live && (!r || r.o !== 'f')) { if (r) x.fs = r.t; keep.push(x); continue } /* fs = 이미 손절에 닿음. 결과는 24시간 뒤에 알림 */
    if (!r) continue;
    if (live) { if (!x.late) tell(isBu(x) ? 'bpay' : 'pay', x, ulPay(x, r, now)) } else if (!x.late) tell('end', x, ulDone(x, r), r.o === 's');
    logEv({ k: 'list-end', v: x.v, b: x.b, s: x.s, st: x.st, ta: x.ta, p: x.e, o: r.o, pct: r2(r.pct), R: r2(r.R), f: r2(r.f), h: r2(r.h), Rh: r2(r.Rh), te: r.t, x: r.x, late: x.late });
    if (live) { x.o = 'f'; keep.push(x); continue }
    if (!isBu(x) && left(x)) keep.push({ ...x, done: 1 }); /* 다른 곳의 같은 코인을 아직 안 봤으면 겹치는지 볼 때까지 남겨 둠 */
  } catch (e) { if (e.wait) { keep.push(x); continue } errs.push(`${isBu(x) ? '급등' : '상장'} ${x.b} ${e.message}`); if (!x.st && !x.w) { x.w = String(e.message).slice(0, 60); dirty = true } if (!x.ta || now < x.ta + (UL.HOLD + 24) * 36e5) keep.push(x); else dirty = true } }
  for (const k of ['soon', 'sig', 'bsig', 'warn', 'pay', 'bpay', 'end']) if (say[k].length) { const X = say[k].map(q => q[1]), p = X.every(isBu) ? 'burst' : 'listing'; /* 상장 되돌림 화면은 코인 이름을 붙여 열면 지금 가격으로 바로 계산함 */
    out.push({ t: say[k].map(q => q[0]).join('\n') + (ulHint[k] ? '\n' + ulHint[k] + (/sig/.test(k) ? srcNote(L.map(x => x.ta === now && x.f)) : '') : ''), k: say[k].every(q => q[2]) ? '' : 'go', b: X.map(x => x.b), p, h: k === 'sig' && X.length === 1 ? X[0].b : '' }); }
  if (dirty) await env.STATE.put('upl', JSON.stringify(keep)); return req; }
/* 사이트용: 같은 확인을 브라우저에서 돌리고 보낼 글과 기록을 돌려줌. calc(b) = 코인 하나를 지금 가격으로 계산 (세 곳 가운데 가장 최근에 시작한 상장으로) */
const listing = { UL, LV, BU, buHit,
  /* 폰에 보낸 신호 x와 그 결과 r(기록의 list-end)을 폰과 같은 글로 */
  sig: (x, cfg = {}) => ulMsg(x, { ...x, fr: x.fr ?? NaN, lev: flLev(x.sp) }, cfg, x.ta) + '\n' + ulHint[isBu(x) ? 'bsig' : 'sig'],
  end: (x, r) => ulDone(x, { ...r, t: r.te, f: r.f ?? NaN, h: r.h ?? NaN }),
  pay: (x, r, now) => ulPay(x, { ...r, t: r.te || now, p: x.e * (1 - (r.pct + UL.FEE - (r.f || 0)) / 100) }, now) + '\n' + ulHint[isBu(x) ? 'bpay' : 'pay'],
  async run(env, cfg = {}) { const out = [], errs = []; EVQ = []; SRCS = {}; const req = await checkListing({ ...env, LOCAL: 1 }, cfg, out, errs), ev = EVQ; EVQ = []; return { out: out.map(x => x.t), errs, ev, req } },
  async calc(b, get) { const now = Date.now(), Z = await Promise.all(ulWhere().map(v => ulStart(b, get, v).then(z => ({ ...z, v }), err => ({ v, err })))), S = Z.filter(z => z.st).sort((a, c) => c.st - a.st), bad = Z.find(z => z.err);
    const z = S.find(z => now - z.st < 3 * 36e5) || Z.find(z => z.old) || (S[0] && { ...S[0], old: 1 }); if (!z && bad) throw bad.err; const o = z || { wait: 1, v: 'up' };
    const f = await ulPerp(b, get, o.v); return f.no ? { ...o, no: f.no } : { ...o, ...f, ...await ulCalc(f, get, now) } } };

async function run(env, cron = false) {
  const cfg = await loadCfg(env); const out = [], errs = []; SRCS = {};
  EVQ = []; REQN = 0; PXS = {}; BULK = {}; MXT = [];
  let flush = null, lst = 0;
  try { flush = await checkFlush(env, cfg, out, errs); } catch (e) { errs.push('flush ' + e.message); }
  /* 투매 확인에 요청이나 CPU를 많이 쓴 분에는 가격·펀딩비·김프·급등 준비·급등락 기록·상장을 다음 분으로 미룸 (4시간봉이 바뀐 뒤가 가장 길어서 15분쯤). 지갑과 알림선은 그대로 봄 */
  const min = Math.floor(Date.now() / 6e4), busy = !!(flush && (flush.req >= 10 || flush.made)) && !env.DRY, rec = !busy && !env.DRY && min % 5 === 4; /* rec = 급등락을 적는 분. 급등 준비는 쉼 */
  if (!busy) try { lst = await checkListing(env, cfg, out, errs); } catch (e) { errs.push('상장 ' + e.message); }
  for (const f of [busy ? null : checkPrice, busy ? null : checkKimp, checkWallets, busy || lst || rec ? null : checkSignals, checkLines, checkWeekly, checkGap, checkCxw]) { if (!f) continue; try { await f(env, cfg, out, errs); } catch (e) { errs.push(e.message); } }
  /* 알림을 먼저 보내고 급등락 기록은 그 뒤에: 기록하다가 무료 플랜 CPU·요청 한도에 걸려도 알림은 이미 나간 뒤임 */
  let sendErr = null, scan = null, logged = 0;
  const msgs = pack(out, cfg); if (msgs.length && !env.DRY) { try { await tg(env, cfg, msgs, 50 - REQN); } catch (e) { sendErr = e.message; errs.push('텔레그램 ' + e.message); } }
  if (rec) try { scan = await checkSurge(env, cfg, REQ_MAX - REQN - 1); } catch (e) { errs.push('급등락 기록 ' + e.message); }
  const ev = EVQ.slice(); try { logged = await flushLog(env, cfg); } catch (e) { errs.push('siglog ' + e.message); }
  /* 살아 있다는 기록: 비트코인을 확인한 분(15분마다)과 새 오류가 났을 때, 그리고 16분 넘게 안 남겼을 때만 씀 (무료 KV 쓰기 하루 1,000번 아끼려고). 사이트 '폰 알림'과 /health가 읽음
     px = 비트코인 봉을 준 거래소, g = 그때 본 시장 투매 값, no = 이번에 거절한 거래소 */
  if (cron && env.STATE && !env.DRY) { try { const hb = JSON.parse(await env.STATE.get('hb') || 'null'), g = flush && flush.gate && !flush.gate.cached ? flush.gate : null, no = Object.fromEntries(Object.entries(PXS).filter(x => x[1].bad).map(x => [x[0], String(x[1].bad).slice(0, 60)]));
    if (!hb || (g && Date.now() - hb.t >= 5 * 60e3) || Date.now() - hb.t >= 16 * 60e3 || (errs.length && !(hb.errs || []).length)) await env.STATE.put('hb', JSON.stringify({ t: Date.now(), n: out.length, errs: errs.slice(0, 6).map(e => String(e).slice(0, 160)), px: g ? Object.keys(SRCS)[0] || null : hb && hb.px, g: g ? { on: g.on, r24: g.r24, r4: g.r4, t: Date.now() } : hb && hb.g, no })); } catch (e) {} }
  if (sendErr) throw new Error(sendErr);
  return { count: out.length, sent: out.length > 0 && !env.DRY, out: out.map(x => x.t), msgs, errs, src: SRCS, logged, ev, scan, flush, lst };
}

/* ---- 설정 점검 /health: 값은 보여 주지 않고 있음/없음만. SITE_KEY가 맞으면(x-key 헤더) 최근 오류와 감시 수까지. ?json=1 이면 JSON ---- */
async function health(req, env, cfg, u) {
  const keyOk = !!env.SITE_KEY && req.headers.get('x-key') === env.SITE_KEY;
  let hb = null, gap = null, cxw = null, up = null, bt = null, bu = null;
  if (env.STATE) { try { hb = JSON.parse(await env.STATE.get('hb') || 'null'); if (cfg.burst !== false) bu = +(/^\{"h":(\d+)/.exec(await env.STATE.get('bus') || '') || [])[1] || null; } catch (e) {} if (keyOk) { try { gap = JSON.parse(await env.STATE.get('gap') || '[]').length; cxw = JSON.parse(await env.STATE.get('cxw') || '[]').length; [up, bt] = await Promise.all(['upk', 'btk'].map(async k => cfg.list === false ? 0 : JSON.parse(await env.STATE.get(k) || '[]').length)); } catch (e) {} } }
  const age = hb ? Math.max(0, Math.round((Date.now() - hb.t) / 60e3)) : null;
  const o = { v: WORKER_V, tg: !!env.TG_TOKEN, config: cfg._bad ? 'bad' : cfg._src ? true : false, cfgFrom: cfg._src || null, chat: !!cfg.chat, kv: !!env.STATE, siteKey: !!env.SITE_KEY, keyOk,
    cron: hb ? (age <= 20 ? 'ok' : 'stale') : 'none', lastRun: hb ? hb.t : null, px: hb && hb.px ? XN[hb.px] || hb.px : null, g: hb && hb.g || null, no: hb && hb.no || null, gap, cxw, up, bt, bu, errs: keyOk && hb ? hb.errs || [] : undefined };
  o.ok = o.tg && o.config === true && o.chat && o.kv && o.cron === 'ok';
  if (u.searchParams.has('json')) return jsn(o);
  const L = ['온체인 데스크 워커 상태', '',
    o.tg ? '✅ 봇 토큰(TG_TOKEN) 있음' : '❌ 봇 토큰(TG_TOKEN) 없음: 워커 → Settings → Variables and Secrets에 Secret으로 넣어요',
    !o.config ? '❌ 알림 설정 없음: 사이트 폰 알림 페이지에서 워커를 연결하고 "저장하고 워커에 올리기"를 눌러요' : o.config === 'bad' ? '❌ CONFIG를 읽을 수 없어요 (JSON 형식 오류): 설정값을 다시 복사해서 통째로 붙여 넣어요' : o.chat ? '✅ CONFIG와 chat id 있음' : '❌ CONFIG에 chat id가 없어요: 폰 알림 페이지 1번 칸에 chat id를 넣고 설정값을 다시 복사해 넣어요',
    o.kv ? '✅ KV 저장소(STATE) 연결됨' : '❌ KV 저장소 없음: Settings → Bindings에 KV namespace를 STATE라는 이름으로 넣어요',
    o.siteKey ? '✅ SITE_KEY 있음' : '– SITE_KEY 없음 (사이트와 연결할 때만 필요해요)',
    o.cron === 'ok' ? `✅ 1분마다 돌고 있어요 (마지막 기록 ${age}분 전, 15분마다 남겨요)` : o.cron === 'stale' ? `❌ 마지막 실행 기록이 ${age}분 전이에요: Settings → Trigger Events의 Cron이 * * * * * 인지 확인해요` : o.kv ? '⏳ 아직 실행 기록이 없어요: Trigger Events에 Cron * * * * * 를 넣었는지 확인해요 (넣고 1~2분 뒤에 생겨요)' : '– KV가 없어서 실행 기록을 남길 수 없어요',
    o.px ? `✅ 시세를 ${o.px}에서 받고 있어요 (바이낸스는 Cloudflare 서버의 요청을 막아서 대신 써요)${o.g ? `. ${kst(o.g.t)}에 본 비트코인: 24시간 ${o.g.r24}%, 4시간 RSI ${o.g.r4}` : ''}` : o.cron === 'ok' ? '⏳ 아직 받은 시세가 없어요: 매시 0·15·30·45분에 비트코인을 확인한 뒤 다시 열어 보세요' : '– 시세는 1분마다 실행이 돌기 시작하면 확인해요',
    '', o.ok ? '모두 갖춰졌어요. 사이트 폰 알림 페이지에서 "테스트 메시지 보내기"를 눌러 보세요.' : '❌ 표시를 고친 뒤 Deploy하고 이 주소를 다시 열어 보세요.'];
  return txt(L.join('\n'));
}

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type,x-key' };
const txt = (s, status = 200) => new Response(s, { status, headers: { 'content-type': 'text/plain; charset=utf-8', ...CORS } });
const jsn = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });
export default {
  run, // 사이트의 '폰 알림' 페이지가 미리보기에 씀
  listing, // 사이트의 '상장 되돌림' 페이지가 같은 계산을 씀
  lines, // 사이트가 알림선을 볼 때 같은 계산을 씀
  async scheduled(ev, env, ctx) { ctx.waitUntil(run(env, true)); },
  async fetch(req, env) {
    const u = new URL(req.url);
    try {
      if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
      if (u.pathname === '/health') return health(req, env, await loadCfg(env), u);
      if (u.pathname === '/') return txt('온체인 데스크 알림 워커 v' + WORKER_V + '. /health = 설정 점검. 나머지는 사이트의 폰 알림 페이지에서 써요');
      /* v12: 문은 여기 하나. 워커 주소는 누구나 부를 수 있어서, 아래 주소는 모두 비밀번호(SITE_KEY)가 맞아야 열림 */
      const key = req.headers.get('x-key');
      if (!env.SITE_KEY || key !== env.SITE_KEY) return jsn({ error: !env.SITE_KEY ? '워커에 SITE_KEY가 없어요' : key ? 'SITE_KEY가 맞지 않아요' : '비밀번호(SITE_KEY)가 있어야 열려요. 사이트의 폰 알림 페이지에서 단추로 눌러 주세요' }, 401);
      const cfg = await loadCfg(env);
      /* v5: 알림 설정을 사이트에서 바로 저장 (Cloudflare 변수 CONFIG를 고칠 필요 없음) */
      if (u.pathname === '/config') {
        if (!env.STATE) return jsn({ error: 'KV(STATE)가 연결되지 않았어요' }, 500);
        if (req.method === 'POST') { const t = await req.text(); if (t.length > 20000) return jsn({ error: '설정이 너무 커요' }, 400); let b; try { b = JSON.parse(t); } catch (e) { return jsn({ error: 'JSON 형식이 아니에요' }, 400); }
          if (!b || typeof b !== 'object' || Array.isArray(b)) return jsn({ error: '객체여야 해요' }, 400); delete b._src; delete b._bad; await env.STATE.put('cfg', JSON.stringify(b)); return jsn({ ok: true, chat: !!b.chat }); }
        const { _src, ...c } = cfg; return jsn({ ...c, _src });
      }
      /* v5: 봇에게 최근 말을 건 대화방의 chat id 찾기 (봇 토큰은 워커 밖으로 나가지 않음) */
      if (u.pathname === '/chatid') {
        if (!env.TG_TOKEN) return jsn({ error: '봇 토큰(TG_TOKEN)이 없어요' }, 400);
        const r = await fetch(`https://api.telegram.org/bot${env.TG_TOKEN}/getUpdates?limit=50`); const o = await r.json().catch(() => ({}));
        if (!r.ok || !o.ok) return jsn({ error: '텔레그램 응답 오류 ' + r.status + ' ' + String(o.description || '').slice(0, 120) }, 502);
        const M = new Map(); for (const x of o.result || []) { const m = x.message || x.edited_message || x.channel_post || x.my_chat_member; const c = m && m.chat; if (c) M.set(c.id, { id: c.id, type: c.type, name: c.title || [c.first_name, c.last_name].filter(Boolean).join(' ') || c.username || '' }); }
        return jsn({ chats: [...M.values()] });
      }
      /* 사이트에서 쓰는 저장 API */
      if (u.pathname === '/lines' || u.pathname === '/journal' || u.pathname === '/gap' || u.pathname === '/cxw') {
        if (!env.STATE) return jsn({ error: 'KV(STATE)가 연결되지 않았어요' }, 500);
        const k = u.pathname.slice(1);
        if (req.method === 'POST') { const b = await req.json(); if (!Array.isArray(b)) return jsn({ error: '배열이어야 해요' }, 400); if (k === 'lines') return jsn(await linesPost(env, cfg, b)); await env.STATE.put(k, JSON.stringify(b.slice(0, 500))); return jsn({ ok: true, n: b.length }); }
        return jsn(JSON.parse(await env.STATE.get(k) || '[]'));
      }
      /* v13: 사이트의 자동 백업. 기기마다 하루 하나(bk:기기:20261225, 45일)와 달마다 하나(bk:기기:202612, 계속). 내용은 사이트가 압축한 글자(OD2:…) 그대로 두고 읽지 않음 */
      if (u.pathname === '/backup') {
        if (!env.STATE) return jsn({ error: 'KV(STATE)가 연결되지 않았어요' }, 500);
        if (req.method === 'POST') {
          const b = await req.json().catch(() => null); if (!b || !/^[a-z0-9]{4,20}$/.test(b.dev) || !/^OD[12]:/.test(b.code) || b.code.length > 8e6) return jsn({ error: '백업 형식이 아니에요' }, 400);
          const t = Date.now(), d = new Date(t + 9 * 36e5).toISOString().slice(0, 10).replace(/-/g, ''), metadata = { t, n: String(b.name || '').slice(0, 40), s: String(b.sum || '').slice(0, 160) };
          await env.STATE.put(`bk:${b.dev}:${d}`, b.code, { metadata, expirationTtl: 45 * 86400 }); await env.STATE.put(`bk:${b.dev}:${d.slice(0, 6)}`, b.code, { metadata });
          return jsn({ ok: true, t });
        }
        const k = u.searchParams.get('k');
        if (k) { const c = /^bk:[a-z0-9]{4,20}:\d{6,8}$/.test(k) && await env.STATE.get(k); return c ? txt(c) : jsn({ error: '그 백업은 남아 있지 않아요' }, 404); }
        const { keys } = await env.STATE.list({ prefix: 'bk:' });
        return jsn({ list: keys.map(x => ({ k: x.name, ...x.metadata })).sort((x, y) => y.t - x.t) });
      }
      if (u.pathname === '/candlog') { /* 읽기 전용: 워커가 남긴 반등 후보 기록 */
        return jsn(env.STATE ? JSON.parse(await env.STATE.get('candlog') || '[]') : []);
      }
      if (u.pathname === '/scan') { /* 읽기 전용: 시장 훑기 상태(hb)와 조합 기록. 사이트 '오늘의 후보'가 이걸 읽음 */
        if (!env.STATE) return jsn({ error: 'KV(STATE)가 연결되지 않았어요' }, 500);
        const [hb, lg] = await Promise.all([env.STATE.get('scanhb'), env.STATE.get('candlog')]);
        return jsn({ v: 2, hb: hb ? JSON.parse(hb) : null, log: JSON.parse(lg || '[]') });
      }
      if (u.pathname === '/siglog') { /* 읽기 전용: 워커가 남긴 신호 기록. ?since=밀리초 를 붙이면 그 뒤 것만. 새 것부터 3,000건쯤 */
        const since = +u.searchParams.get('since') || 0, L = (env.STATE && await env.STATE.get('siglog')) || '[]';
        return since ? jsn(JSON.parse(L).filter(e => e.t > since)) : new Response(L, { headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });
      }
      if (u.pathname === '/open') { /* v15: 진행 중인 상장·급등 신호와 최근 신호 기록. 사이트가 2분마다 읽어서 폰에 보낸 값을 그대로 보여 줌. ?since=밀리초 뒤의 기록만. CPU를 아끼려고 기록은 풀지 않고 글자에서 골라냄 */
        const since = +u.searchParams.get('since') || 0, [L, E] = env.STATE ? await Promise.all([env.STATE.get('upl'), env.STATE.get('siglog')]) : [];
        const ev = ((E || '').slice(0, 2e5).match(/\{"k":"list[^{}]*\}/g) || []).filter(e => +e.slice(-14, -1) > since).slice(0, 60);
        return new Response(`{"list":${cfg.list !== false},"burst":${cfg.burst !== false},"open":${L || '[]'},"ev":[${ev.join(',')}]}`, { headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } });
      }
      if (u.pathname === '/cx') { /* 거래소 중계: ?ex=kucoin&sym=EVAA (체인별 입출금·호가), &all=1 (전체 코인 체인 목록), &tk=1 (USDT 마켓 시세), &book=1&sym=EVAA (호가창 100단계). ex=bitget은 all·tk·book */
        const ex = u.searchParams.get('ex'), sym = (u.searchParams.get('sym') || '').toUpperCase(), symOk = /^[A-Z0-9]{1,20}$/.test(sym);
        if (ex === 'bitget') { if (u.searchParams.get('all')) return jsn(await bgAll()); if (u.searchParams.get('tk')) return jsn(await bgTickers());
          if (u.searchParams.get('book')) return symOk ? jsn(await bgBook(sym)) : jsn({ error: 'sym은 영문·숫자 20자까지' }, 400);
          return jsn({ error: 'ex=bitget은 all=1, tk=1, book=1만 돼요' }, 400); }
        if (ex !== 'kucoin') return jsn({ error: 'ex는 kucoin 또는 bitget' }, 400);
        if (u.searchParams.get('all')) return jsn(await kcAll());
        if (u.searchParams.get('tk')) return jsn(await kcTickers());
        if (!symOk) return jsn({ error: 'sym은 영문·숫자 20자까지' }, 400);
        if (u.searchParams.get('book')) return jsn(await kcBook(sym));
        return jsn(await kcOne(sym));
      }
      if (u.pathname === '/weekly') { const out = []; await checkWeekly({ ...env, FORCE_WEEKLY: true }, cfg, out); if (out.length) await tg(env, cfg, pack(out, cfg)); return txt(out.map(x => x.t).join('\n') || '보낼 내용이 없어요'); }
      if (u.pathname === '/test') { /* 방금 저장한 chat id가 KV에 퍼지기 전에도 보낼 수 있게 받을 방을 같이 받음 */
        const b = req.method === 'POST' ? await req.json().catch(() => null) : null; await tg(env, { ...cfg, chat: b && b.chat || cfg.chat }, pack([{ t: '✅ 온체인 데스크 알림 연결됐어요. 신호가 오면 이렇게 글 아래에 화면을 여는 단추가 붙어요.', p: 'home' }], cfg)); return txt('텔레그램으로 테스트 메시지를 보냈어요.'); }
      if (u.pathname === '/run') return jsn(await run(env));
      return jsn({ error: '없는 주소예요' }, 404);
    } catch (e) { return txt('오류: ' + e.message, 500); }
  }
};
