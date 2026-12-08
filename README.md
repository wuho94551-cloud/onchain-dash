# 온체인 데스크

코인 하나를 검색하면 CVD, 거래소 유입·유출, 언락 일정, 주요 보유자를 한 화면에서 보는 개인용 대시보드.

- CVD·미결제약정·펀딩·청산: Gate.io 선물 공개 API (키 불필요)
- 언락: DefiLlama 공개 데이터셋 (키 불필요)
- 주요 보유자: Ethplorer (무료 키 권장)
- 거래소 유입·유출: Dune API (무료 키 필요)

API 키는 사이트의 "API 키" 메뉴에서 입력하며, 각 기기 브라우저의 localStorage에만 저장됩니다. 코드에 키를 넣지 마세요.

## 알림 워커의 신호 기록

`worker/odesk-alert.js`는 급등 준비 신호의 시작·종료, 반등 후보, 거래량 급증(24시간 ±5% + 거래량 평소 3배 이상)을 KV의 `siglog`에 시각·가격과 함께 남깁니다. `GET <워커주소>/siglog` (헤더 `x-key: SITE_KEY`, 선택 `?since=밀리초`)로 새 것부터 최대 3,000건을 받습니다. CONFIG에 `"log": false`를 넣으면 기록을 끄고, `"surge": false`는 거래량 급증 기록만 끕니다.

## 체인 갭 (gap.html)

같은 토큰의 두 체인 DEX 가격 갭과 Symbiosis 브릿지 교환비를 반영한 실효 갭을 비교합니다. 브릿지 교환비와 coverage ratio는 Symbiosis 호스트 체인(13863860)의 Octopool을 공개 RPC로 직접 읽습니다(`indexToAsset`, 오라클 `quoteFrom`). 사이트에서 "폰 알림 워커에 올리기"를 누르면 `POST <워커주소>/gap`(헤더 `x-key: SITE_KEY`)으로 감시 목록이 KV `gap`에 저장되고, 워커가 2분마다 차익·수렴·coverage 변화·풀 유동성 공급/회수·거래소 체인별 입출금 변화를 텔레그램으로 보냅니다. CONFIG에 `"gap": false`를 넣으면 끕니다.
