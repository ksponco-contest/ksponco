![올팍 — 올림픽공원 3D 방문 가이드](public/images/olpark-readme-cover-features.png)

# 올팍

**공연 전부터 귀가까지, 올림픽공원을 한눈에.**

올팍은 실제 지리·시설 데이터를 바탕으로 서울 올림픽공원을 탐색하는 3D 방문 가이드입니다. 공연 일정과 좌석 시야, 보행 동선, 지하철 막차, 주차, 혼잡도, 커뮤니티를 한 지도에서 연결합니다.

## 주요 기능

- **3D 공원 탐색**: 실제 공원 경계와 건물·수목·보행로를 조감도와 보행 시점으로 둘러봅니다.
- **공연과 좌석 시야**: 공연 일정과 공연장 정보를 확인하고 지원 공연장은 좌석별 무대 시점을 미리 봅니다.
- **막차런**: 공연 종료 시각부터 역 출구와 목적지행 막차까지 계산해 언제, 어디로 나가야 하는지 안내합니다.
- **교통과 주차**: 지하철역·출구, 주차구역, 실시간 입차 현황과 공연일 예상 이용률을 함께 보여 줍니다.
- **혼잡도와 방문 정보**: 공연 시간·날씨·보행 경로를 반영한 혼잡도와 공원 시설 정보를 지도 위에 표시합니다.
- **커뮤니티**: 공연 동행, 현장 팁, 분실물과 사람 찾기 글을 장소와 공연에 연결합니다.

## Docker로 실행 (팀 공용)

Docker Desktop만 있으면 Node·Python 설치 없이 같은 환경에서 실행됩니다. 소스 폴더가 컨테이너에 연결되어 파일을 고치면 바로 반영됩니다.

```sh
docker compose up            # http://localhost:3000
docker compose run --rm data # public/data 재생성 (npm run data)
docker compose --profile prod up --build prod  # 프로덕션 빌드로 실행
```

`package.json`이나 `requirements.txt`가 바뀌면 `docker compose up --build -V`로 이미지와 의존성 볼륨을 새로 만듭니다. 방문 정보 API 주소는 `.env.example`을 `.env`로 복사해 채우면 컨테이너가 읽습니다. Blender는 이미지에 없으며, 모델 재생성은 로컬 Blender로 합니다. Mac·Windows에서는 Docker 경유 파일 감시가 로컬 실행보다 느릴 수 있습니다. 커밋 규칙은 [CONTRIBUTING.md](CONTRIBUTING.md)를 따릅니다.

## 로컬 실행

Node.js 24 이상과 npm을 사용합니다. 저장소에 지도 산출물이 포함되어 있어 일반 실행과 배포 빌드는 Python이나 Overpass 연결 없이 동작합니다.

```sh
npm ci
npm run dev
```

Vercel 배포에서는 로컬 SQLite 대신 Turso를 사용합니다. Turso에서 발급한
`TURSO_DATABASE_URL`과 `TURSO_AUTH_TOKEN`을 `.env.local`과 Vercel 환경변수에
서버 전용으로 등록한 뒤, 최초 한 번 `npm run db:setup`으로 테이블과 예시 글을
준비합니다. 두 값이 없거나 하나만 설정된 Vercel 요청은 임시 파일 DB로 대체하지
않고 오류를 냅니다. 로컬 개발은 키를 비워 두면 기존 `var/community.db`를 사용합니다.

## 지도와 방문 정보

[로컬 지도](http://localhost:3000)에서 휠로 확대하고, 드래그로 회전하고, 오른쪽 버튼 드래그로 지도를 옮길 수 있습니다. 시설을 선택하면 카메라 중심이 해당 위치로 이동합니다. 전체 보기에서 공원 경계와 접근 지하철역이 모두 들어오도록 최대 축소 거리를 정합니다. 왼쪽 사이드바는 지도 위 버튼으로 접고 펼칩니다. 모바일에서는 두 손가락으로 확대·축소하고, 하단 시트 손잡이로 시설 목록을 펼칩니다. 시설명, 영문명, 별칭, 주차구역 ID로 검색할 수 있습니다.

지도에는 다음 방문 정보가 함께 표시됩니다.

- **지하철역**: 올림픽공원역(5·9호선), 몽촌토성역(8호선), 한성백제역(9호선)과 출구 13곳. 라벨에 호선 색 배지가 붙고, 역을 선택하면 호선 정보를 보여 줍니다.
- **주차장**: 12곳. 구역마다 진입 출입문과 인근 시설을 안내하고, 동2·남2·북2문 실시간 합계를 표시합니다.
- **편의시설**: 화장실은 아이콘으로 표시하고, "공중화장실"로 검색해도 찾을 수 있습니다. 평화의광장 일대 건물에는 입점명을 표시합니다.
- **커뮤니티**: `지금 올림픽공원은...` 패널에서 공연 동행, 현장 팁, 분실물과 사람 찾기 글을 장소·공연에 연결합니다. 로그인 없이 닉네임과 항목별 비밀번호로 글·댓글을 작성하고 관리합니다. [기능과 운영 조건](docs/community.md)

우리금융아트홀과 티켓링크 라이브 아레나는 시설 패널의 **좌석 시야 보기**로 실내에 들어가, 좌석 위치별로 무대를 바라보는 시점을 고를 수 있습니다.

```sh
npm test
npx tsc --noEmit
npm run lint
npm run build
```

프로덕션은 `npm run build` 후 `npm start`로 실행합니다. 지도 자산은 정적 파일이고 방문 정보와 도보 경로는 Next.js 서버에서 제공합니다. [방문 정보 API와 공급자 설정](docs/visitor-api.md) `/?debug`를 열면 렌더러가 기록한 프레임률, 드로우콜, 삼각형 수가 나타납니다. 로컬 Chrome이 설치되어 있으면 개발 서버 실행 중에 다음 명령으로 데스크톱·모바일 폭에서 검색, 선택, 레이어 전환과 스크린샷을 재검증할 수 있습니다.

```sh
node scripts/park/verify-browser.mjs
```

## 데이터 재생성

저장소 루트에서 실행합니다. Python 3.11 이상을 사용합니다.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r scripts/park/requirements.txt
node scripts/park/fetch-osm.mjs
npm run data
npm test
```

기본 수집 명령은 캐시가 있으면 레이어 개수만 출력합니다. 원본 갱신은 `node scripts/park/fetch-osm.mjs --refresh`로 수행합니다. 갱신 후 좌표 기준점과 시설 식별자를 확인하고 데이터를 다시 빌드합니다.

공연장 실내 모델은 한국체육산업개발 실감형 콘텐츠 원본 GLB(79~170MB)를 압축해서 만듭니다. 원본은 용량 때문에 저장소에 넣지 않으므로 `assets/kspo/`에 `WooriArtHall.glb`, `SKHandBall.glb`를 둔 뒤 실행합니다. 결과는 `public/models/interior/`에 저장됩니다.

```sh
node scripts/park/interiors.mjs
```

## 올림픽공원 모형

KSPO DOME 중심이 원점이며 동쪽이 +X, 남쪽이 +Z입니다. 지형은 서울시 1:5,000 등고선·표고점을 보간한 8m 격자에서 생성합니다. 녹지·보행로·보행 카메라가 같은 높이를 사용하며, 호수와 해자는 수역별로 평탄화합니다. 높이는 KSPO DOME 중심의 보간 표고를 기준으로 표시합니다. [서울시 등고선·표고점](https://data.seoul.go.kr/dataList/OA-22241/F/1/datasetView.do)

공연장 5곳과 세계평화의문·벨로드롬·올림픽수영경기장은 건물 윤곽에 맞춘 Blender GLB입니다. KSPO DOME은 막구조 지붕, 트러스, 루버 벽체, 출입구 글자까지 표현했습니다. 지붕·입면·색상은 모형 표현이며, 상세 실측 도면의 복원 정확도를 제공하지 않습니다. GLB는 저장소에 포함되어 있으며 모델 재생성에만 Blender가 필요합니다. `--` 뒤에 모델 이름을 적으면 해당 건물만 다시 만듭니다.

```sh
blender --background --factory-startup --python-exit-code 1 --python scripts/park/model-venues.py
blender --background --factory-startup --python-exit-code 1 --python scripts/park/model-venues.py -- kspodome
```

88잔디마당과 수변무대는 한국체육산업개발 실감형 콘텐츠 GLB(`public/models/immersive/`)를 공원 좌표에 맞춰 배치합니다. 수변무대 자리에 있던 Blender 모형은 표시하지 않습니다. 테니스경기장은 위성사진에서 센터코트 모서리를 OSM 좌표에 맞춰 코트·관람석·부속동을 배치했고(`tennis.py`), 동부 주차장은 지도에서 판독한 주차열로 구획선을 그렸습니다(`parking_layout.py`). 관람석 단수, 부속동 높이, 개별 주차칸은 모형 표현입니다.

## 구조

- `src/app`은 정적 페이지와 메타데이터, `src/components/ui`는 시설 탐색·정보 패널과 모바일 시트를 담당합니다.
- `src/components/scene`은 지면, 수목, 건물, 실감형 모형(`ImmersiveLandmarks.tsx`), 공연장 실내(`Interior.tsx`), 카메라, 라벨을 나누어 렌더링합니다. 공원 전용 장면을 한 디렉터리에 모았습니다. 선택과 카메라 명령은 `src/stores/parkStore.ts`에서 공유합니다.
- `src/lib/park`에는 공연장 좌석 시점(`interiors.ts`)과 시설 아이콘 연결(`icons.ts`)이 있습니다. 아이콘 이미지는 `public/icons/`에 둡니다.
- `src/features/community`는 커뮤니티 화면과 브라우저 상태, `src/lib/community`는 글 검증 규칙, `src/server/community`는 로컬 SQLite·배포 Turso 저장과 HTTP 처리를 담당합니다. API와 운영 조건은 [커뮤니티 문서](docs/community.md)에 정리했습니다.
- `scripts/park/build-park.mjs`는 웹과 같은 `src/lib/geo/projection.ts`로 좌표를 변환합니다. PDF 처리·최소제곱 정렬·폴리곤 연산을 같은 Python 환경에서 실행하도록 `guide.py`와 `assemble.py`로 묶었습니다. `facilities.py`는 CP949 CSV의 표시 데이터와 FAQ 연결을, `tennis.py`와 `parking_layout.py`는 테니스장과 동부 주차장 배치를 생성합니다.
- `public/data/park.json`은 미터 단위 장면이고 `facilities.json`은 POI ID로 연결되는 상세 데이터입니다. `context.json`은 공원 밖 시가지(OSM 건물·도로·수면)로, `npm run data`가 `context.py`로 함께 만듭니다. 공연·혼잡도·주차 오버레이와 도보 경로는 기존 장면 위에 표시합니다.
- `public/models/park`은 Blender로 만든 공원 모형, `public/models/interior`는 공연장 실내, `public/models/immersive`는 88잔디마당·수변무대 실감형 모델입니다.

[데이터 출처 및 정렬 오차](docs/data-sources.md) · [커뮤니티 기능](docs/community.md) · [검증 화면](docs/verification/)

## 보행 시점

상단의 **보행 시점**을 누르거나 `/?view=walk`로 진입합니다. 기본 출발점은 KSPO DOME 인근 산책로입니다. **위치 변경**에서 공원의 다른 지점을 선택할 수 있습니다. 화면을 드래그해 시선을 돌리고 WASD·방향키 또는 화면의 이동 버튼으로 걷습니다. **전체 지도**나 Esc로 조감도로 돌아갑니다.

전체 장면과 보행 카메라는 [Blender 원본](data/park/olympic-park.blend)에 들어 있습니다. 공원 지형, 건축, 수목, 산책로 시설을 컬렉션별로 편집할 수 있습니다. 건물, 공원 활엽수(장식용 수목·나홀로나무), 침엽수 수관은 각각 `model-venues.py`, `model-park-tree.py`, `model-crowns.py`로 생성하며, `assemble-blender.py`는 GLB와 지형 데이터로 전체 장면을 구성합니다. 네 스크립트는 저장소 루트에서 각각 새 Blender 세션으로 실행합니다.
