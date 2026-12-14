# 온체인 데스크

코인 하나를 검색하면 CVD, 거래소 유입·유출, 언락 일정, 주요 보유자를 한 화면에서 보는 개인용 대시보드.

- CVD·미결제약정·펀딩·청산: Gate.io 선물 공개 API (키 불필요)
- 언락: DefiLlama 공개 데이터셋 (키 불필요)
- 주요 보유자: Ethplorer (무료 키 권장)
- 거래소 유입·유출: Dune API (무료 키 필요)

API 키는 사이트의 "API 키" 메뉴에서 입력하며, 각 기기 브라우저의 localStorage에만 저장됩니다. 코드에 키를 넣지 마세요.

## 알림 워커의 신호 기록

`worker/odesk-alert.js`는 급등 준비 신호의 시작·종료, 반등 후보, 거래량 급증(24시간 ±5% + 거래량 평소 3배 이상)을 KV의 `siglog`에 시각·가격과 함께 남깁니다. `GET <워커주소>/siglog` (헤더 `x-key: SITE_KEY`, 선택 `?since=밀리초`)로 새 것부터 최대 3,000건을 받습니다. CONFIG에 `"log": false`를 넣으면 기록을 끄고, `"surge": false`는 거래량 급증 기록만 끕니다.

`GET <워커주소>/health`는 봇 토큰(TG_TOKEN), CONFIG와 chat id, KV(STATE), SITE_KEY, 1분마다 실행되는지를 값 없이 있음/없음으로 알려 줍니다. `?json=1`이면 JSON이고, 헤더 `x-key: SITE_KEY`가 맞으면 최근 오류와 체인 갭 감시 수도 줍니다. 실행 기록은 KV `hb`에 15분에 한 번만 씁니다(1분마다 읽기만). 사이트 '폰 알림'의 '워커 상태 보기'가 이걸 읽습니다.

## 체인 갭 (gap.html, gapfind.html)

같은 토큰이 두 체인에서 다른 값에 거래될 때 가격 차와 Symbiosis 브릿지 교환비를 같이 봅니다. 브릿지 교환비와 coverage ratio는 Symbiosis 호스트 체인(13863860)의 Octopool을 공개 RPC로 직접 읽습니다(`indexToAsset`, 오라클 `quoteFrom`). cash·liability는 모든 자산이 18자리(WAD)이고, 견적 수량은 각 sToken의 자릿수입니다. 브릿지 뒤 수익 = 교환비 × 가격 차 − 1이고, 진입 신호는 싼 쪽 → 비싼 쪽 교환비가 바닥에서 회복하는 순간입니다. 슬리피지는 TON은 STON.fi `POST /v1/swap/simulate`, BSC는 PancakeSwap v3 QuoterV2(`0xB048Bbc1Ee6b733FFfCFb9e9CeF7375518e25997`)로 계산하고, 그 밖은 DEX 유동성으로 어림합니다.

`gapfind.html`(갭 찾기)은 두 모드가 있습니다. "체인끼리"는 게이트·비트겟 코인 목록의 체인별 컨트랙트 주소(워커를 연결하면 쿠코인도, "넓게"는 CoinGecko `coins/list?include_platform=true`를 하루 한 번 받아 이 브라우저에 저장)와 바이낸스·Bybit 선물 목록을 맞춘 뒤 DexScreener 체인별 가격으로 갭을 찾고, "감시에 추가"로 `gap.html#add=<JSON>`에 넘깁니다. DexScreener `tokens/v1`은 주소 30개까지 받지만 응답은 관련 높은 30쌍까지라서, 30쌍이 꽉 찬 응답에서 빠진 주소만 더 작게 나눠 다시 묻습니다. 위 8개는 1,000달러 실제 견적(EVM은 KyberSwap `/{chain}/api/v1/routes`, Solana는 Jupiter `swap/v1/quote`, TON은 STON.fi 시뮬레이션)으로 사고팔아 봅니다. "거래소끼리"는 8개 거래소의 현물 시세 전체와 공개 입출금 상태(게이트 `spot/currencies`, 빗썸 `assetsstatus/multichain/ALL`, 비트겟 `spot/public/coins`, 쿠코인은 워커, 업비트는 김프 페이지에 넣은 키로 `status/wallet`)로 가격 차와 옮길 길, 같은 토큰 여부(컨트랙트 주소)를 봅니다.

사이트에서 "폰 알림 워커에 올리기"를 누르면 `POST <워커주소>/gap`(헤더 `x-key: SITE_KEY`)으로 감시 목록이 KV `gap`에 저장되고, 워커가 2분마다 앞의 12개를 확인해 차익(브릿지 뒤 수익과 DEX 깊이로 어림한 규모별 수익), 교환비 회복, 반대 방향 보너스, coverage 변화, 풀 유동성 공급/회수($1,000 이상), 거래소 체인별 입출금 변화를 텔레그램으로 보냅니다. 실행당 외부 요청은 체인 수만큼의 DexScreener와 RPC 묶음 1번(10분마다 거래소 3번 더)이고, KV `gapst`는 10분에 한 번만 씁니다. CONFIG에 `"gap": false`를 넣으면 끕니다.

`GET <워커주소>/cx?ex=kucoin&sym=EVAA`(헤더 `x-key: SITE_KEY`)는 브라우저에서 CORS로 막힌 쿠코인 공개 API를 대신 읽어 체인별 입출금과 호가를 돌려줍니다. `&all=1`은 전체 코인의 체인 목록, `&tk=1`은 USDT 마켓 시세입니다. `ex=bitget`도 `&all=1`, `&tk=1`을 지원해서, 브라우저에서 비트겟 공개 API가 막히면 갭 찾기 페이지가 워커로 대신 읽습니다.
