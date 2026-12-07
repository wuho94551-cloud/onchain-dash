사이트에 없던 데이터로 급등 신호를 다시 본 시험 (2026-12-07 추가 시험)의 받는 코드와 요약 파일
연구 화면(study.html)의 "사이트에 없던 데이터로 다시 보기" 표를 만든 재료입니다. 사이트가 불러 쓰는 파일은 아닙니다.

무엇이 들어 있나
  data/events.json.gz      급등 신호 시각 목록 {ev:[[종목, 초],...3,625건], ev20:[...1,809건]} (Bybit 종목명, 1시간 봉 종가 시각)
  data/x-pos-ev.json.gz    신호 시점과 1·4·24·72·168시간 전의 Binance 롱숏 비율 3가지와 미결제약정
  data/x-pos-pan.json.gz   매일 0시(UTC)의 같은 값 (미리 담기 표에 사용)
  data/x-agg-ev.json.gz    신호 전 1·6·24시간의 Binance 선물 체결을 주문 크기 5구간 × 매수/매도로 합친 금액
  data/x-depth-ev.json.gz  신호 전 1·6시간의 Binance 선물 호가 두께 (현재가 ±1·2·5% 안 매수/매도 잔량)
  data/x-listing.json.gz   Binance 선물 첫 거래일(bf), 현물 첫·마지막 거래일(bs, be), 현물 종목명(sp)

만든 순서 (모두 Binance 공개 과거 파일 data.binance.vision 에서 받음, 가입·키 없음)
  1) symmap.py        Bybit 종목명 -> Binance 선물 종목명. 이름이 다른 코인은 가격 대조로 확인한 것만 연결
  2) s3ls.py          파일 목록 받는 도구
  3) get_metrics.py   선물 metrics 일별 파일(5분 간격 미결제약정, 롱숏 비율) 1년치를 종목별로 저장
  4) feat_metrics.py  -> x-pos-ev.json, x-pos-pan.json  (신호 시각보다 5분 이상 전에 찍힌 마지막 값만 사용)
  5) plan_files.py    신호 앞뒤로 필요한 코인·날짜 목록
  6) get_heavy.py     aggTrades(체결), bookDepth(호가) 일별 파일을 받아 시간별로 요약
  7) feat_heavy.py    -> x-agg-ev.json, x-depth-ev.json
  8) listings.py      -> x-listing.json  (현물은 같은 날 선물 종가와 ±10% 안에서 맞는 것만 같은 코인으로 인정)

돌릴 때
  코드 안의 경로는 /tmp/ext/ 를 기준으로 적혀 있습니다 (받은 파일 /tmp/ext/metrics, /tmp/ext/agg, /tmp/ext/depth, 결과 /tmp/ext/out).
  events.json.gz 는 풀어서 /tmp/ext/keys/events.json 에 두면 됩니다.
  받은 원본은 수십 GB라 저장소에 넣지 않았고, 위 요약 파일만 넣었습니다.

표 계산
  ../ext-data-2026-12-07.js 가 위 요약 파일을 읽고, 빗썸·Bybit·시장 분위기 지표는 브라우저에서 직접 받아 표를 계산합니다.
  빗썸·Bybit 값은 저장소에 없어서 실행할 때 다시 받습니다. 거래소가 과거 기록 제공 범위를 줄이면 같은 숫자가 안 나올 수 있습니다.
