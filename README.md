# 온체인 데스크

코인 하나를 검색하면 CVD, 거래소 유입·유출, 언락 일정, 주요 보유자를 한 화면에서 보는 개인용 대시보드.

- CVD·미결제약정·펀딩·청산: Gate.io 선물 공개 API (키 불필요)
- 언락: DefiLlama 공개 데이터셋 (키 불필요)
- 주요 보유자: Ethplorer (무료 키 권장)
- 거래소 유입·유출: Dune API (무료 키 필요)

API 키는 사이트의 "API 키" 메뉴에서 입력하며, 각 기기 브라우저의 localStorage에만 저장됩니다. 코드에 키를 넣지 마세요.

## 알림 워커의 신호 기록

`worker/odesk-alert.js`는 급등 준비 신호의 시작·종료, 반등 후보, 거래량 급증(24시간 ±5% + 거래량 평소 3배 이상)을 KV의 `siglog`에 시각·가격과 함께 남깁니다. `GET <워커주소>/siglog` (헤더 `x-key: SITE_KEY`, 선택 `?since=밀리초`)로 새 것부터 최대 3,000건을 받습니다. CONFIG에 `"log": false`를 넣으면 기록을 끄고, `"surge": false`는 거래량 급증 기록만 끕니다.

`GET <워커주소>/health`는 봇 토큰(TG_TOKEN), CONFIG와 chat id, KV(STATE), SITE_KEY, 1분마다 실행되는지를 값 없이 있음/없음으로 알려 줍니다. `?json=1`이면 JSON이고, 헤더 `x-key: SITE_KEY`가 맞으면 최근 오류와 체인 갭·막힌 갭 감시 수도 줍니다. 실행 기록은 KV `hb`에 15분에 한 번만 씁니다(1분마다 읽기만). 사이트 '폰 알림'의 '워커 상태 보기'가 이걸 읽습니다.

### 워커 v5: 사이트에서 설정 저장, chat id 찾기, 자동 올리기

- `POST <워커주소>/config`(헤더 `x-key: SITE_KEY`)는 폰 알림 페이지의 알림 조건을 KV `cfg`에 저장합니다. 워커는 KV `cfg`가 있으면 그걸 쓰고, 없으면 예전처럼 Cloudflare 변수 `CONFIG`를 씁니다. `GET /config`는 지금 쓰는 설정을 돌려줍니다.
- `GET <워커주소>/chatid`(헤더 `x-key`)는 텔레그램 `getUpdates`로 봇에게 말을 건 대화방의 id와 이름을 돌려줍니다. 봇 토큰은 워커 밖으로 나가지 않습니다.
- `worker/wrangler.toml`은 Cloudflare Workers Builds(GitHub 연결)로 워커를 자동으로 올리기 위한 설정입니다. 처음 한 번 `id` 자리에 KV 네임스페이스 ID를 넣고, Cloudflare 워커 → Settings → Builds에서 이 저장소와 Root directory `/worker`를 연결합니다. `keep_vars = true`라서 대시보드 변수를 지우지 않고, 비밀값(TG_TOKEN, SITE_KEY)은 그대로 남습니다.
- 사이트는 `/health?json=1`의 `v`가 `common.js`의 `WORKER_V`(지금 6, 투매 반등 알림이 들어간 버전)보다 작으면 헤더 '📱 폰 알림' 옆 점을 주황으로 칠합니다.

## 업비트 요청

업비트는 브라우저(Origin 헤더가 있는 요청)의 시세 요청을 10초에 1번만 받습니다([공지](https://docs.upbit.com/kr/changelog/origin_rate_limit)). 그래서 사이트의 업비트 시세는 `common.js`의 `OD.upbitAll()` 한 곳에서 원화 마켓 전체를 받고, 받은 값을 localStorage `od-upb`에 두고 모든 화면·탭이 같이 씁니다. 다른 업비트 시세 요청도 `OD.upbitSlot()`으로 차례를 기다립니다.

## 체인 갭 (gap.html, gapfind.html)

같은 토큰이 두 체인에서 다른 값에 거래될 때 가격 차와 Symbiosis 브릿지 교환비를 같이 봅니다. 브릿지 교환비와 coverage ratio는 Symbiosis 호스트 체인(13863860)의 Octopool을 공개 RPC로 직접 읽습니다(`indexToAsset`, 오라클 `quoteFrom`). cash·liability는 모든 자산이 18자리(WAD)이고, 견적 수량은 각 sToken의 자릿수입니다. 브릿지 뒤 수익 = 교환비 × 가격 차 − 1이고, 진입 신호는 싼 쪽 → 비싼 쪽 교환비가 바닥에서 회복하는 순간입니다. 슬리피지는 TON은 STON.fi `POST /v1/swap/simulate`, BSC는 PancakeSwap v3 QuoterV2(`0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997`)로 계산하고, 그 밖은 DEX 유동성으로 어림합니다.

`gapfind.html`(갭 찾기)은 두 모드가 있습니다. "체인끼리"는 게이트·비트겟 코인 목록의 체인별 컨트랙트 주소(워커를 연결하면 쿠코인도, "넓게"는 CoinGecko `coins/list?include_platform=true`를 하루 한 번 받아 이 브라우저에 저장)와 바이낸스·Bybit 선물 목록을 맞춘 뒤 DexScreener 체인별 가격으로 갭을 찾고, "감시에 추가"로 `gap.html#add=<JSON>`에 넘깁니다. DexScreener `tokens/v1`은 주소 30개까지 받지만 응답은 관련 높은 30쌍까지라서, 30쌍이 꽉 찬 응답에서 빠진 주소만 더 작게 나눠 다시 묻습니다. 위 8개는 1,000달러 실제 견적(EVM은 KyberSwap `/{chain}/api/v1/routes`, Solana는 Jupiter `swap/v1/quote`, TON은 STON.fi 시뮬레이션)으로 사고팔아 봅니다. "거래소끼리"는 8개 거래소의 현물 시세 전체와 공개 입출금 상태(게이트 `spot/currencies`, 빗썸 `assetsstatus/multichain/ALL`, 비트겟 `spot/public/coins`, 쿠코인은 워커, 업비트는 김프 페이지에 넣은 키로 `status/wallet`)로 가격 차와 옮길 길, 같은 토큰 여부(컨트랙트 주소)를 봅니다.

같은 토큰 판단(체인끼리): 거래소 목록은 기호로 묶지만, 한 출처(거래소 하나, CoinGecko 코인 하나, Symbiosis 풀 하나)가 같이 올린 주소끼리만 "같은 토큰"으로 이어서 비교합니다. 기호만 같고 이어지지 않는 줄은 "근거 없음"으로 기본 숨김입니다. 주소는 체인마다 모양을 확인하고(EVM 0x+40자, Solana base58, Tron T+33자, TON), TON은 EQ·UQ·`0:hex`를 한 주소로 보고 DexScreener에는 EQ 형태로 묻습니다. DexScreener가 요청 제한(429)이나 연결 실패를 주면 세 일꾼이 같이 10·20·40초 쉬었다가 그 묶음만 다시 받습니다.

거래소끼리: 바이낸스 `ticker/24hr`의 `closeTime`, OKX·비트겟 `ts`, 업비트 `trade_timestamp`로 오래 멈춘 마켓(3시간, 업비트 12시간)과 호가가 양쪽 다 빈 마켓을 뺍니다. 주소로 같은 토큰을 못 가리면 다른 거래소 가격과 견줘 "혼자 다른 값"(중앙값과 15% 넘게 차이, 다른 두 곳 이상이 5% 안), "두 무리"(가격 순으로 1.3배 넘게 끊기고 양쪽 두 곳 이상)를 표시합니다. 투자 유의는 업비트 `market/all?is_details=true`의 `market_event`, 빗썸 `v1/market/all?isDetails=true`의 `market_warning`으로 보여 줍니다.

실제 호가 (거래소끼리): "위 8개 실제 호가"는 두 거래소 호가창(바이낸스 data-api `depth`, OKX `market/books`, Bybit `market/orderbook`, 게이트 `spot/order_book`은 100단계, 업비트 `orderbook?count=30`, 빗썸 `public/orderbook`은 30단계, 비트겟·쿠코인은 워커 `/cx?…&book=1` 또는 비트겟 직접)을 받아, 싼 곳 매도 호가로 1,000달러어치를 사고 출금 수수료를 뺀 뒤 비싼 곳 매수 호가에 파는 값을 계산합니다. 출금 수수료는 키 없이 알려 주는 비트겟(`withdrawFee` + 출금량 × `extraWithdrawFee`)과 쿠코인(`withdrawalMinFee`와 출금량 × `withdrawFeeRate` 중 큰 것)에서 살 때만, 열린 체인 중 가장 싼 것으로 뺍니다. 원화 마켓은 그 거래소 테더 원화 호가의 가운데 값으로 바꿉니다. 거래 수수료는 빼지 않습니다.

갭 기록: 찾을 때마다 1% 넘는 갭(거래소끼리는 모든 거래소 짝, 체인끼리는 토큰과 두 체인 주소)을 이 브라우저 localStorage(`od-gapseen-x`, 체인끼리는 범위마다 `od-gapseen-d-<범위>`)에 남기고, 가격 차 아래에 처음 본 때·연속 횟수·지난번 가격 차를 보여 줍니다. 시세나 가격을 못 받아 확인 못 한 짝은 끊지 않고 이어 두고, 14일 넘게 안 보인 것은 지웁니다 (2,000개까지).

막힌 갭이 열리면 알림: 거래소끼리 결과에서 막힌 줄의 "열리면 알림"을 누르면 `POST <워커주소>/cxw`로 목록(6개까지)이 KV `cxw`에 저장됩니다. 워커는 체인 갭이 쉬는 홀수 분마다 두 개씩 돌아가며 게이트·빗썸·비트겟·쿠코인 공개 입출금 상태를 읽고(실행당 바깥 요청 많아야 4개, 상태가 바뀐 회차만 시세 몇 개 더), 막혔던 길이 열리거나 다시 막히면 그때 가격 차와 함께 보냅니다. 상태를 못 읽은 회차는 건너뛰고, KV `cxwst`는 상태가 바뀔 때만 씁니다. CONFIG에 `"cxw": false`를 넣으면 끄고, `"cxwN"`으로 한 번에 보는 개수를 바꿉니다.

지난 기록 다시 보기(gap.html): 봉마다 그 봉이 끝나기 전 마지막 풀 기록의 블록에서 오라클 `quoteFrom`을 지금 크기로 다시 불러(지난 블록 `eth_call`) 알림과 같은 기준의 교환비를 만듭니다. 풀 상태는 풀 기록(교환·공급·회수·채우기·상태 변경)이 있을 때만 바뀌어서 그 블록만 물으면 됩니다. 실제 체결 교환비는 점으로 같이 그립니다. 업비트·빗썸 원화 가격은 그 거래소의 테더 원화 가격으로 나눕니다(공식 환율로 나누면 김프가 갭으로 보임).

사이트에서 "폰 알림 워커에 올리기"를 누르면 `POST <워커주소>/gap`(헤더 `x-key: SITE_KEY`)으로 감시 목록이 KV `gap`에 저장되고, 워커가 2분마다 앞의 12개를 확인해 차익(브릿지 뒤 수익과 DEX 깊이로 어림한 규모별 수익), 교환비 회복, 반대 방향 보너스, coverage 변화, 풀 유동성 공급/회수($1,000 이상), 거래소 체인별 입출금 변화를 텔레그램으로 보냅니다. 실행당 외부 요청은 체인 수만큼의 DexScreener와 RPC 묶음 1번(10분마다 거래소 3번 더)이고, KV `gapst`는 10분에 한 번만 씁니다. CONFIG에 `"gap": false`를 넣으면 끕니다.

`GET <워커주소>/cx?ex=kucoin&sym=EVAA`(헤더 `x-key: SITE_KEY`)는 브라우저에서 CORS로 막힌 쿠코인 공개 API를 대신 읽어 체인별 입출금과 호가를 돌려줍니다. `&all=1`은 전체 코인의 체인 목록, `&tk=1`은 USDT 마켓 시세입니다. `&book=1&sym=EVAA`는 호가창 100단계입니다. `ex=bitget`도 `&all=1`, `&tk=1`, `&book=1`을 지원해서, 브라우저에서 비트겟 공개 API가 막히면 갭 찾기 페이지가 워커로 대신 읽습니다. 체인 목록(`&all=1`)에는 체인별 출금 수수료(코인 개수)와 비율도 들어 있습니다.

## 투매 반등 알림 (os.html과 같은 규칙)

워커는 15분봉이 마감되는 분마다 비트코인 15분봉·4시간봉으로 시장 투매(24시간 −7% 이하 또는 마감 4시간 RSI 25 이하)를 확인합니다. 투매 중에는 4시간봉이 바뀔 때마다 거래대금 상위 120종목(사이트처럼 코인 무기한 선물만. 금·은·주식 선물은 빼고, 거래소 정보는 하루 한 번 받아 KV `flcoin`에 적음)의 4시간봉을 20개씩 나눠 받아 후보(4시간 RSI 35 이하·7일 −25% 이하)를 KV `flush`에 적고, 15분봉 마감 뒤 0~4분에 후보의 15분봉으로 A·A+(저점 직후 강한 반등 캔들, 투매 2시간 이상)를 찾아 텔레그램으로 보내고 `siglog`에 `k: "flush"`로 남깁니다. 투매가 시작될 때도 한 번 보냅니다. 투매 확인에 요청을 10개 넘게 쓴 분에는 무료 플랜 요청 한도(실행당 50개) 때문에 급등 준비·시장 훑기를 쉽니다. CONFIG에 `"flush": false`를 넣으면 끕니다.
