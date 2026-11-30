# 방문 정보 서버

프로덕션은 Node.js 24 이상의 Next.js 서버로 실행한다. 같은 도메인이 페이지와 API를 제공한다. 프런트엔드에는 공급자 URL이나 인증 토큰을 전달하지 않는다. 선택적 공급자는 .env.example의 값을 .env.local이나 배포 환경에 설정한다.

| GET 경로 | 원천 및 동작 |
| --- | --- |
| /api/park/events | 한국체육산업개발 공식 일정 화면의 JSON 엔드포인트에서 한국 시간 기준 이번 달과 다음 달을 조회한다. 행사 번호로 중복을 제거하고 공식 명칭을 시설 ID로 연결한다. 포스터 파일명은 기관 이미지 경로의 `imageUrl`로 변환한다. 소개 본문은 일반 텍스트로 전달하며 주최·문의·상세 주소는 원자료에 있을 때 표시한다. |
| /api/park/operations | 공식 도보·광장 이용 시간. 운영 피드가 설정되면 서버에서 조회한다. 정규 시간에는 현장 통제 여부가 포함되지 않는다. |
| /api/park/parking | 설정된 공급자의 최근 15분 이내 구역별 실측 주차 관측만 제공한다. 공급자가 없거나 최근 실측값이 없으면 빈 목록을 반환한다. |
| /api/park/parking-summary | 한국체육산업개발 실시간 주차 API의 동2·남2·북2문 합계 `parking_sum`을 `reportedCount`로 제공한다. `updatedAt`은 API 확인 시각이다. 공원 전체 약 2,800대는 별도의 공식 안내 수치이며, 집계 범위가 달라 잔여 면수를 계산할 수 없다. [실시간 주차 API 명세](https://www.ksponco.or.kr/pubData/64?mid=a10106020000) · [공원 주차시설 안내](https://www.ksponco.or.kr/olympicpark/customFaq/list?mid=a20701000000&order=&page=1&search=%EC%A3%BC%EC%B0%A8&searchCg=) |
| /api/park/weather | 공원 위치의 현재 날씨. `PARK_KMA_SERVICE_KEY`가 있으면 기상청 단기예보 조회서비스(초단기실황의 기온·습도·강수형태, 초단기예보의 하늘상태)를 격자 nx=62, ny=126으로 조회하고, 없으면 Open-Meteo 현재 날씨로 대체한다. `sky`(clear·cloudy·overcast·rain·snow), `temperature`, `humidity`, 태양 고도로 정한 `night`를 제공하며 10분간 재사용한다. [기상청 단기예보 조회서비스](https://www.data.go.kr/data/15084084/openapi.do) |
| /api/park/crowd | [서울시 실시간 도시데이터 화면](https://data.seoul.go.kr/SeoulRtd/map)의 올림픽공원 현재 혼잡 등급(`value`)과 추정 인구 범위(`populationMin`, `populationMax`)를 제공한다. `updatedAt`은 조회 시각이다. `PARK_CROWD_URL`을 설정한 환경에는 기존 구역별 관측·예측 공급자 계약을 적용한다. |
| /api/park/walk?from=auto&to=venue_kspodome | 지도상 출입문·시설 ID를 받는다. auto는 연결 경로가 있는 가까운 출입문을 선택한다. 반환값은 출발지 ID와 동쪽 X·남쪽 Z 미터 좌표의 점 목록이다. |

모든 정보 응답은 items, source, state, updatedAt을 제공한다. published는 게시된 정보, live는 최근 관측 또는 실시간 집계, stale은 지난 자료, unavailable은 표시할 정보 없음, error는 조회 실패다. 정상 응답의 빈 items는 제공된 항목이 없음을 뜻한다. 서버는 같은 프로세스의 중복 요청을 합치며 기본적으로 30초간 응답을 재사용한다. 정상 응답의 경우 공연 일정은 5분, 날씨는 10분간 재사용한다. 공연·운영·별도 공급자의 구역별 혼잡도는 갱신 실패 시 마지막 정상 응답 또는 보관본이 있으면 표시한다. 클라이언트는 열린 탭에서 분당 한 번 확인한다.

## 공급자 계약

PARK_PARKING_URL과 PARK_CROWD_URL은 GET으로 JSON 객체를 반환해야 한다. source는 출처 이름, items는 아래 필드를 가진 배열이다. PARK_OPERATIONS_TOKEN, PARK_PARKING_TOKEN, PARK_CROWD_TOKEN을 설정하면 해당 URL에 Bearer 인증 헤더를 전송한다.

| 항목 | 형식 |
| --- | --- |
| facilityId | public/data/park.json의 POI ID. 주차는 parking 종류만 허용 |
| observedAt | 시간대가 포함된 ISO 8601 관측 또는 예측 산출 시각 |
| method | measured 또는 estimated |
| value | 원활, 보통, 혼잡, 매우 혼잡 |
| available, capacity | 선택 필드. 0 이상의 정수인 주차 가능·총 대수 |
| polygon | 선택 필드. 같은 지도 좌표계의 구역 외곽선. 외곽선이 없으면 해당 지점에만 기호를 표시 |

구역별 주차는 15분이 지난 관측과 예측을 제외한다. 실시간 주차 합계나 구역별 주차 갱신이 실패하면 503과 빈 목록을 반환한다. 혼잡도는 15분을 초과한 관측이 포함되면 stale, 예측이 포함되면 published로 표시한다. 운영 피드는 source, updatedAt, items를 갖고 각 항목에 id, title, value 문자열을 제공한다. 운영 피드 및 주차·혼잡도 피드 URL은 배포 관리자가 설정한다.

주차 집계는 주차 탭이 보이는 브라우저에서만 최대 1분에 한 번 자동 조회한다. 정상 응답은 브라우저에서 30초, CDN에서 60초간 재사용하며, CDN은 이후 30초 동안 갱신 중에 직전 응답을 보낼 수 있다. 서버는 30초간 같은 공급자 응답을 재사용하고 동시 호출을 합친다. 요금·목적지별 주차 안내는 [공식 주차 안내](https://www.ksponco.or.kr/olympicpark/parkingInfo?mid=a20111000000)를 바탕으로 앱에 포함한다.

## 경로와 위치 정확도

scripts/park/walk-network.py는 기존 지도에서 산책로·광장·포장면을 읽어 건물과 수면을 제외하고 1m 격자의 보행 영역을 생성한다. 경로 API는 연결된 인접 셀만 따라간 뒤 같은 보행 영역 안에서 선을 단순화한다. 표시 길이와 시간은 출입문 인근부터 목적지 인근 보행면까지의 추정치다. 현장 통제, 계단의 접근성, 실제 건물 출입구와 대기 시간은 데이터에 포함되지 않는다.

[공식 공연 일정](https://www.ksponco.or.kr/olympicpark/eventInfo/eventInfoListText?mid=a20301010200) · [공원 이용 시간](https://www.ksponco.or.kr/menu.es?mid=a20101000000)

## 검증

`npm test`는 공연장 5곳에 대해 출입문에서 연결된 보행 경로가 있는지 확인한다. `npm run build` 후 `node scripts/park/verify-api.mjs`는 별도의 로컬 테스트 서버에서 공급자 인증, 중복 요청 병합, 실측·예측 구분, 빈 응답, 갱신 실패 시각 보존, 경로 API를 검증한다. `node scripts/park/verify-browser.mjs`는 실행 중인 앱에서 공연 선택, 귀가 계획(날짜 기반 시간표 자동 판정·환승 막차 경로·역산·심야 행사 운영 안내·출구별 계산 근거), 시설 검색, 경로 요청, 지도 객체 클릭, 모바일 패널, 보행 시점 진입·이동과 복귀를 검사한다. 기본 주소는 `http://localhost:3000`이고 `PARK_URL`로 바꾼다. 개발 서버는 자신이 뜬 호스트가 아닌 곳에서 오는 `/_next` 요청을 막으므로 `127.0.0.1`로 접속하면 장면이 로더에서 멈춘다.
