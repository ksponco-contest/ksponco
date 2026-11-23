# Olympic Park 3D

서울 올림픽공원의 실제 경계와 건물 외곽선, 한국체육산업개발 종합안내도와 시설 데이터를 함께 탐색하는 정적 3D 지도입니다. KSPO DOME 중심이 원점이며 동쪽이 +X, 남쪽이 +Z입니다.

## 로컬 실행

Node.js 24 이상과 npm을 사용합니다. 저장소에 지도 산출물이 포함되어 있어 일반 실행과 배포 빌드는 Python이나 Overpass 연결 없이 동작합니다.

```sh
npm ci
npm run dev
```

[로컬 지도](http://localhost:3000)에서 휠로 확대하고 드래그로 회전할 수 있습니다. 우클릭 드래그로 이동합니다. 모바일에서는 두 손가락으로 줌과 이동을 조작하고, 하단 시트 손잡이로 시설 목록을 펼칩니다. 시설명, 영문명, 별칭, 주차구역 ID로 검색할 수 있습니다.

```sh
npm test
npx tsc --noEmit
npm run lint
npm run build
```

빌드 결과는 `out/`입니다. `/?debug`를 열면 렌더러가 기록한 프레임률, 드로우콜, 삼각형 수가 나타납니다. 로컬 Chrome이 설치되어 있으면 개발 서버 실행 중에 다음 명령으로 데스크톱·모바일 폭에서 검색, 선택, 레이어 전환과 스크린샷을 재검증할 수 있습니다.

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

## 구조

- `src/app`은 정적 페이지와 메타데이터, `src/components/ui`는 시설 탐색·정보 패널과 모바일 시트를 담당합니다.
- `src/components/scene`은 지면, 수목, 건물, 카메라, 라벨을 나누어 렌더링합니다. 공원 전용 장면을 한 디렉터리에 모았습니다. 선택과 카메라 명령은 `src/stores/parkStore.ts`에서 공유합니다.
- `scripts/park/build-park.mjs`는 웹과 같은 `src/lib/geo/projection.ts`로 좌표를 변환합니다. PDF 처리·최소제곱 정렬·폴리곤 연산을 같은 Python 환경에서 실행하도록 `guide.py`와 `assemble.py`로 묶었습니다. `facilities.py`는 CP949 CSV의 표시 데이터와 FAQ 연결을 생성합니다.
- `public/data/park.json`은 미터 단위 장면이고 `facilities.json`은 POI ID로 연결되는 상세 데이터입니다. 혼잡도·이동 경로 레이어와 공연 데이터 연결은 확장 지점만 제공합니다.

[데이터 출처 및 정렬 오차](docs/data-sources.md) · [검증 화면](docs/verification/)
