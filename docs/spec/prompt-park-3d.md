# 작업 프롬프트: 올림픽공원 3D 디지털 트윈 웹 (v1, 2026-11-24)

> 이 문서는 코딩 에이전트에게 그대로 전달하는 작업 지시서입니다.
> 작업 폴더: 이 저장소 루트(`ksponco/`). 모든 경로는 루트 기준 상대 경로입니다.
> `docs/spec/design.md`, `docs/spec/boilerplate.md`와 내용이 충돌하면 **이 문서가 우선**합니다.

---

## 0. 범위 변경 요약 (반드시 먼저 읽을 것)

- 이전 계획은 "공원은 three.js, 공연장 내부는 Blender로 만든 GLB"였습니다.
- **이번 작업에서는 Blender 작업(KSPO DOME 내부, 좌석, 좌석 시점)을 전부 제외합니다.**
- 이번 작업의 목표는 단 하나입니다: **실제 지리 데이터에 기반한 올림픽공원 전체 3D 지도 웹사이트.**
- `assets/` 폴더(Blender·GLB 원본, 수백 MB)는 **읽지도, 수정하지도, 삭제하지도, 커밋하지도 마세요.** `.gitignore`에 `assets/`를 넣으세요.
- 공연장 외관은 GLB가 아니라 **OSM 건물 외곽선을 돌출(Extrude)한 지오메트리**로 표현합니다. 존재하지 않는 `.glb` 파일을 참조하지 마세요.

---

## 1. 역할

당신은 Three.js, React Three Fiber, WebGL, GIS(좌표계·GeoJSON·OSM)에 능숙한 Senior Graphics Engineer 겸 Full-stack Engineer입니다.
서울 송파구 올림픽공원을 **실제 지리적 배치 그대로** 3D로 시각화하고, 사용자가 자유롭게 탐색할 수 있는 웹사이트를 구현합니다.
임의로 만든 가상 공원이나 임의 위치의 건물 모형은 실패로 간주합니다.

## 2. 프로젝트 맥락

- 이 프로젝트는 **「2026년도 한국체육산업개발 공공데이터 활용 경진대회」 출품작**입니다. 안내문: `docs/공모전_안내문.txt`
- **제출 마감: 2026-12-01(화) 18:00.** 3D 공원 지도는 서비스의 기반이고, 이후 공연 탐색·혼잡도 기능이 그 위에 올라갑니다. 따라서 **3D 공원 지도는 빠르게, 동작하는 상태로** 완성해야 합니다.
- 기관(한국체육산업개발) 공공데이터를 **최소 1종 이상 반드시 활용**해야 합니다. 3D 지도 단계에서도 아래 6.5절의 기관 CSV를 연결합니다.
- 수상 시 **2028년까지 서비스를 운영**해야 하므로, 서버·DB 없이 **정적 배포(Vercel)** 로 운영비를 0원에 가깝게 유지합니다.
- 최종 사용자는 공연 관람객입니다. **모바일 웹(웹뷰)과 데스크톱 모두**에서 동작해야 합니다.

**최우선 성공 기준:** 사용자가 3D 지도를 보고 실제 올림픽공원의 공간 구조(호수·해자·녹지·광장·길)와 주요 공연장·출입문·주차장의 위치를 이해할 수 있는가.

## 3. 이미 확보한 자료 (새로 만들기 전에 먼저 확인)

| 경로 | 내용 | 비고 |
|---|---|---|
| `docs/reference/올림픽공원_종합안내도.pdf` | 기관 공식 종합안내도. **벡터 PDF**(도형 약 11,000개, 지도 영역 약 8,000개) | 지면 레이어의 원천 |
| `docs/reference/올림픽공원_종합안내도.png` | 같은 안내도의 이미지 | 라벨·위치 판독용 |
| `docs/reference/안내도_벡터추출.png` | PDF 벡터 추출 결과 미리보기 | 추출 품질 확인용 |
| `data/park/pdf_shapes.json` | PDF에서 색상으로 분류한 폴리곤 1,234개 (`grass` 104, `water` 63, `paved_light` 338, `paved` 338, `dark` 194, `other` 197). 좌표는 **PDF 좌표계**, 형식 `{cls, fill, area, pts}` | 프로토타입. 곡선은 끝점만 이어져 있어 각짐 |
| `data/raw/*.csv` | 기관 공공데이터 CSV. **인코딩 CP949** | 6.5절 참고 |
| `docs/데이터_조사.md` | 기관 데이터 58종 조사 결과 | |
| `docs/spec/design.md` | 전체 서비스 설계 (Blender 관련 부분은 이번 범위 제외) | |

사전 조사로 확인된 사실 (재검증하세요):
- OSM에 올림픽공원 일대 건물 약 412개, 그중 약 360개에 높이 또는 층수 정보가 있습니다. 올림픽체조경기장(KSPO DOME), 핸드볼경기장, 우리금융아트홀, 올림픽홀, 수영장 등이 이름과 함께 등록되어 있습니다. 보행로(footway)는 약 209개입니다.
- Overpass API는 과부하로 응답하지 않는 경우가 실제로 있었습니다. 재시도와 캐시가 필수입니다.

## 4. 기술 스택

| 영역 | 선택 |
|---|---|
| 프레임워크 | Next.js (App Router, 최신 안정판) + TypeScript (strict) |
| 스타일 | Tailwind CSS, shadcn/ui, lucide-react |
| 3D | three, @react-three/fiber, @react-three/drei |
| 상태 | zustand |
| 데이터 빌드 | Node 스크립트(`.mjs`/`.ts`) + 필요 시 Python(PDF 처리) |
| 배포 | Vercel 정적 배포 (배포는 사용자 확인 후 진행) |

- 카메라 제어는 drei `<CameraControls>`(`setLookAt(..., true)`로 부드러운 이동)를 권장합니다. OrbitControls를 쓴다면 보간을 직접 구현하세요. **GSAP는 쓰지 않습니다.**
- Turf.js 등 GIS 라이브러리는 **빌드 스크립트에서 실제로 필요할 때만** 추가하고, 클라이언트 번들에는 넣지 마세요.
- 사용하지 않는 라이브러리를 추가하지 마세요.
- WebGL 렌더링은 Client Component(`"use client"`)에서만 실행합니다. 페이지 셸과 정적 메타데이터는 Server Component로 둡니다.

## 5. 핵심 설계 원칙: 오프라인 데이터 빌드 → 정적 JSON → 클라이언트 렌더링

```
[빌드 파이프라인: 개발자 PC에서 실행, 결과만 커밋]
안내도 PDF ── extract-pdf-shapes ──┐
OSM(Overpass) ── fetch-osm(캐시) ──┼─▶ build-park ─▶ public/data/park.json ─▶ [웹: 렌더링 + 인터랙션만]
기관 CSV(CP949) ── parse-csv ──────┘                 public/data/facilities.json
```

- 좌표 변환, 폴리곤 정리, 병합, 높이 추정, 출처 태깅은 **모두 빌드 단계**에서 끝냅니다.
- 클라이언트는 정적 JSON을 불러와 지오메트리를 만들고 그리기만 합니다. 런타임에 Overpass를 호출하지 마세요.
- 빌드 산출물(`public/data/*.json`)과 OSM 캐시(`data/park/osm_raw.json`)는 커밋합니다. 그래야 Overpass가 죽어도 작업이 막히지 않습니다.

## 6. 데이터 확보와 가공

### 6.1 OSM (Overpass) — 건물·실측 좌표의 기준

수집 대상 (올림픽공원 경계 + 약 200m 여유 bbox):
- 공원 경계 (`leisure=park`, name=올림픽공원)
- 건물 (`building=*`): 외곽선, `height`, `building:levels`, `name`, `name:en`
- 도로 (`highway=*`: 차도와 footway/path/pedestrian 구분)
- 수계 (`natural=water`, `water=*`, `waterway=*`)
- 녹지 (`landuse=grass`, `leisure=garden`, `natural=wood` 등)
- 주차장 (`amenity=parking`), 출입구 (`entrance=*`, `barrier=gate`), 광장 (`place=square`, `highway=pedestrian` 면)
- 편의시설 (`amenity=toilets`, `information`, `cafe` 등), 지하철역 출입구 (`railway=subway_entrance`)

요구 사항:
- 지수 백오프 재시도 + 미러 서버 순환(`overpass-api.de`, `overpass.kumi.systems`, `overpass.private.coffee` 등).
- 결과를 `data/park/osm_raw.json`에 캐시하고, 캐시가 있으면 다시 요청하지 않습니다(`--refresh` 옵션으로만 갱신).
- 요청 시 사용자 개인정보를 헤더나 URL에 넣지 마세요. User-Agent는 일반적인 클라이언트 이름을 씁니다.

### 6.2 안내도 PDF 벡터 — 지면 레이어의 기준

`data/park/pdf_shapes.json` 프로토타입을 개선합니다.
- **베지어 곡선 샘플링**: 현재는 곡선의 끝점만 이어서 각져 보입니다. 곡선 구간을 샘플링해 부드럽게 만듭니다.
- 겹치거나 잘게 쪼개진 같은 분류의 조각을 합칩니다.
- 분류 규칙을 다듬습니다: `grass`(녹지), `water`(호수·해자), `plaza`(광장), `path`(산책로), `ground`(기본 지면). `dark`/`other`는 무엇인지 안내도 PNG와 대조해 확인하고, 판단이 안 되면 버립니다.
- 안내도의 텍스트 라벨(시설명)을 PDF에서 추출할 수 있으면 POI 위치 판독에 활용합니다.

### 6.3 PDF ↔ 실측 좌표 정렬 (가장 중요)

안내도는 일러스트 지도라서 축척·방향이 실측과 다릅니다.
- OSM에서 위치가 명확한 **기준점을 5곳 이상** 고릅니다 (예: KSPO DOME 중심, 88호수 중심, 평화의광장 중심, 올림픽홀, 몽촌해자의 특징점 등).
- 각 기준점의 PDF 좌표와 실측 좌표를 짝지어 **최소제곱 아핀 변환**을 구합니다.
- **기준점별 잔차(미터)와 RMS 오차를 출력하고 문서에 기록**하세요. 잔차가 큰 점(예: 30m 이상)은 원인을 조사합니다.
- 아핀 하나로 오차가 크면 구역별 변환(삼각분할 piecewise affine)을 검토하되, 그 사실과 이유를 문서에 남깁니다.

### 6.4 레이어별 원천 데이터 우선순위

| 레이어 | 1순위 | 2순위 | 비고 |
|---|---|---|---|
| 공원 경계 | OSM | 안내도 | |
| 건물 외곽선·높이 | **OSM** | — | 안내도 건물은 비스듬한 입체 일러스트라 외곽선으로 쓰지 않음 |
| 녹지·호수·광장·산책로 | **안내도(정렬 후)** | OSM | OSM이 더 정확한 구간이 있으면 근거를 남기고 교체 가능 |
| 차도 | OSM | 안내도 | |
| 출입문·주차장 구역(P1A~P11) | 안내도 라벨 + OSM | 기관 CSV의 구역명 | 위치는 안내도 판독이면 `confidence: "aligned"` |
| 지하철역 | OSM | | |

건물 높이 규칙:
1. OSM `height` → `confidence: "measured"`
2. `building:levels × 3.5m` → `confidence: "estimated"`, 근거 `"levels"`
3. 둘 다 없으면 용도별 기본값 → `confidence: "estimated"`, 근거 `"default"`. UI에 "높이 추정"으로 표시합니다.

### 6.5 기관 공공데이터 연결 (공모전 필수 요건)

`data/raw/`의 CSV는 **CP949**입니다. 빌드 스크립트에서 UTF-8로 변환해 읽으세요.

| 파일 | 3D 지도에서의 쓰임 |
|---|---|
| `주차장_혼잡도.csv` | 주차구역 ID 목록(`P1A`, `P1B`, `P2`~`P11`) → 주차장 POI의 ID·이름 기준. 혼잡도 값 자체는 간헐적 스냅샷이므로 이번 단계에서는 "최근 기록"으로만 표시 가능 |
| `잔디시설정보.csv` | 잔디마당 8곳(나홀로나무, 피크닉장, 88잔디마당 등)의 개방시간·링크 → 해당 녹지 POI 정보 패널 |
| `FAQ.csv` | 시설 관련 FAQ를 시설 정보 패널에 연결 (키워드 매칭, 매칭 근거 기록) |
| `영문_공연정보.csv` | 이번 단계에서는 연결 구조만. 공연장 영문명 매칭은 다음 단계 |

모든 시설 데이터에는 `source`(어느 데이터에서 왔는지)를 남깁니다.

### 6.6 출처·신뢰도 기록

- 모든 피처에 `source`와 `confidence`를 붙입니다.
  - `source`: `"osm" | "guide-map" | "kspo-csv" | "manual"`
  - `confidence`: `"measured"`(실측 데이터 그대로) / `"aligned"`(안내도를 정렬해 얻음) / `"estimated"`(추정)
- `"manual"`은 정말 필요한 경우에만 쓰고, 왜 직접 입력했는지 `docs/data-sources.md`에 적습니다.
- 확인하지 못한 사실을 만들어내지 마세요. 모르면 비워 두고 "미확인"으로 표시합니다.
- 화면 하단에 `© OpenStreetMap contributors`(ODbL)와 "올림픽공원 종합안내도: 한국체육산업개발" 출처를 표기합니다.

## 7. 좌표계 (프로젝트 공통 약속, 변경 금지)

- 단위 **미터**. three.js 규약대로 **Y축이 위**, **X = 동쪽(+)**, **Z = 남쪽(+)**.
- **원점 = KSPO DOME 중심(OSM 외곽선 중심점), 지면 높이 0.** 향후 공연장 내부 모델을 같은 좌표로 맞추기 위한 결정입니다.
- 위경도 → 미터: 원점 기준 등장방형 근사 (공원 크기 약 1.5km라 오차는 무시 가능)
  - `x = (lon − lon0) × 111320 × cos(lat0)`
  - `z = −(lat − lat0) × 110540`
- 이 변환은 `src/lib/geo/projection.ts` 한 곳에만 구현하고, 빌드 스크립트와 클라이언트가 **같은 모듈을 공유**합니다. 역변환(미터 → 위경도)도 함께 제공합니다.
- 실제 거리 검증: 두 지점의 하버사인 거리와 변환 후 유클리드 거리 차이가 1% 이내인지 단위 테스트로 확인합니다.
- 지형 고저차: 몽촌토성 일대에 실제 고저차가 있지만, 이번 단계는 **평면 지형**으로 구현합니다. 높이는 `getElevation(x, z)` 함수 하나로만 조회하도록 해서(현재는 0 반환) 나중에 DEM(국토지리정보원 수치표고모델 등)을 붙일 수 있게 둡니다.

## 8. 데이터 계약 (`src/types/park.ts`)

```ts
type Source = "osm" | "guide-map" | "kspo-csv" | "manual";
type Confidence = "measured" | "aligned" | "estimated";
type Vec2 = [number, number];            // [x, z] 미터

type LayerKind = "ground" | "grass" | "water" | "plaza" | "path" | "road";

interface ParkData {
  version: 1;
  origin: { lat: number; lon: number }; // KSPO DOME 중심
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  boundary: Vec2[];                      // 공원 경계
  layers: { kind: LayerKind; source: Source; polygons: Vec2[][] }[];
  lines: { kind: "road" | "footway"; source: Source; width: number; points: Vec2[] }[];
  buildings: ParkBuilding[];
  pois: Poi[];
  alignment: { method: string; controlPoints: number; rmsMeters: number }; // 6.3 결과
  generatedAt: string;
}

interface ParkBuilding {
  id: string;                            // "osm_way_123456" 또는 "venue_kspodome"
  name?: { ko: string; en?: string };
  category: "concert" | "sports" | "facility" | "other";
  center: Vec2;
  footprint: Vec2[][];                   // 외곽 링 + 구멍(있으면)
  height: number;
  heightSource: "osm-height" | "levels" | "default";
  confidence: Confidence;
  source: Source;
  venueId?: string;                      // 주요 공연장만
  modelUrl?: string;                     // 이번 단계에서는 항상 비워 둠
  description?: string;
}

interface Poi {
  id: string;                            // "gate_...", "parking_P1A", "station_..."
  kind: "gate" | "parking" | "venue" | "station" | "plaza" | "lawn" | "amenity";
  name: { ko: string; en?: string };
  position: Vec2;
  source: Source;
  confidence: Confidence;
  info?: Record<string, string>;         // 개방시간 등 (CSV 연결 결과)
}
```

필요하면 필드를 추가해도 되지만, `source`와 `confidence`는 빼지 마세요.

## 9. 3D 장면

### 9.1 반드시 식별 가능해야 하는 시설

| 시설 | 비고 |
|---|---|
| KSPO DOME (올림픽체조경기장) | 원점 |
| 핸드볼경기장 | 현재 공식 명칭은 기관 사이트·OSM으로 확인하고, 별칭을 `name`에 함께 기록 |
| 올림픽홀 | |
| 우리금융아트홀 | |
| 88잔디마당, 88호수 수변무대 | 야외 공연장 (건물이 아니면 POI·영역으로 표현) |
| 주요 출입문 | 안내도·OSM 기준 |
| 주차장 P1A~P11 | 6.5절 CSV의 구역명과 일치 |
| 지하철역 (올림픽공원역, 몽촌토성역, 한성백제역 등) | OSM 기준 |
| 평화의광장, 몽촌해자, 88호수, 몽촌토성 | 랜드마크 |

### 9.2 지면

- 레이어별 폴리곤을 `ShapeGeometry`로 만들고 XZ 평면에 눕힌 뒤, **`mergeGeometries`로 레이어당 메시 1개**로 합칩니다.
- z-fighting 방지: 레이어별로 높이를 1~5cm씩 다르게 줍니다 (ground < grass < plaza < path < road < water), 또는 `polygonOffset`을 씁니다.
- 산책로·차도(선 데이터)는 폭이 있는 리본 지오메트리로 만들어 레이어당 1개로 병합합니다.
- 수목: 녹지 영역 안에 저폴리 나무를 `InstancedMesh`로 배치할 수 있습니다. 단, **실제 수목 위치 데이터가 아니므로 장식임을 문서에 명시**합니다. 밀도는 성능 예산 안에서 조절합니다.

### 9.3 건물

1. 외곽선(구멍 포함) → `THREE.Shape` → `ExtrudeGeometry`(depth = height, bevel 없음)
2. 회전해서 Y-up으로 세우고 실제 좌표에 배치
3. 일반 건물은 하나로 병합(드로우콜 절약). **주요 공연장은 개별 메시**로 두어 hover·click 대상이 되게 합니다.
4. BoxGeometry로 대체하지 마세요. 외곽선 형태가 실제와 같아야 합니다.
5. 지오메트리는 `useMemo`로 한 번만 생성하고, 언마운트 시 `dispose()`합니다.

### 9.4 시각 스타일

- 건축 모형 같은 미니멀한 아이소메트릭 지도 + 디지털 트윈 대시보드 느낌. 외부 서비스 디자인을 그대로 베끼지 않습니다.
- 차분한 팔레트: 녹지와 물과 포장면과 건물이 한눈에 구분되게. 공연장은 강조색 하나로 구분합니다.
- 조명: 반구광(HemisphereLight) + 태양광(DirectionalLight) 1개. 그림자는 데스크톱에서만 켜고(낮은 해상도 shadow map), 모바일에서는 끕니다. AO는 성능을 측정한 뒤 여유가 있을 때만 적용합니다.
- 라벨: drei `<Html>` 또는 스프라이트. **동시에 20개 이하**, 줌이 멀면 공연장만, 가까우면 출입문·주차장까지 보여 줍니다.

### 9.5 카메라

- `PerspectiveCamera`. 시작 시 공원 전체가 화면에 들어오는 대각선 상공 시점(하향 35~55°).
- 휠/핀치 확대·축소, 드래그 회전, 우클릭/두 손가락 패닝.
- **지면 아래로 내려가지 못하게** 극각(polar angle)과 최소 높이를 제한합니다. 공원 밖으로 너무 멀리 패닝되지 않게 경계를 둡니다.
- 모든 카메라 이동은 보간합니다: 전체 보기, 선택 건물로 이동, 초기 위치 복귀, 북쪽 정렬(방향 초기화), 선택 건물 주변 자동 회전(토글).

## 10. 인터랙션

- **Hover**: 건물 강조(emissive 또는 색 변화), 이름 툴팁, 커서 `pointer`. 터치 기기에서는 hover 없이 탭으로 처리합니다.
- **Click/Tap**: ① 선택 강조 ② 해당 건물로 카메라 이동 ③ 정보 패널 열기 ④ 이름·분류·높이(추정 여부 포함)·출처·관련 CSV 정보 표시 ⑤ 다른 건물 선택 시 이전 선택 해제. 빈 곳 클릭 시 선택 해제.
- **검색**: 시설명(한/영, 별칭 포함) 검색 → 결과 클릭 시 해당 위치로 이동.
- **레이어 토글**: Buildings / Roads / Vegetation / Water / Facilities(POI). Crowd Density와 Navigation Route는 토글 자리만 두고 "준비 중"으로 비활성 표시합니다.
- 상태는 zustand 스토어 하나(`src/stores/parkStore.ts`)에 둡니다: `selectedId`, `hoveredId`, `layers`, `cameraCommand` 등. 3D 컴포넌트는 필요한 슬라이스만 구독해 불필요한 리렌더를 막습니다.

## 11. UI/UX

전체 화면 3D 캔버스 위에 반투명 플로팅 패널을 올립니다. UI가 지도를 지나치게 가리면 안 됩니다.

**데스크톱 (≥ 1024px)**
- 상단: 로고(Olympic Park 3D), 시설 검색, 전체 보기 버튼, 레이어 설정
- 좌측: 공연장 목록, 시설 카테고리(공연장·출입문·주차장·역·잔디마당), 검색 결과
- 우측: 선택 시설 상세(위치, 설명, 출처·신뢰도, "공연 정보 연결 예정" 영역)
- 우측 하단: 카메라 초기화, 확대·축소, 방향 초기화

**모바일 (< 1024px)**
- 상단: 검색 + 레이어 버튼
- 좌측 패널 대신 하단 시트(접힌 상태 기본, 엄지로 끌어올림). 선택 시설 정보도 하단 시트로 표시
- 지도 컨트롤은 엄지가 닿는 위치

공통: 깔끔한 타이포그래피, 부드러운 전환, 한국어 기본(영문 이름은 보조 표기), 로딩 중 진행 표시, WebGL 미지원 시 안내 메시지.

## 12. 향후 확장을 위한 구조 (지금은 구현하지 않음)

**과하게 미리 만들지 마세요.** 아래는 "나중에 끼워 넣을 자리"만 확보합니다.

- **혼잡도**: 보행로 단위가 아니라 **구역 단위**(광장·공연장 주변·주차장 등)로 색을 칠하는 방식이 확정되어 있습니다. 지금은 `Zone { id, polygon, name }` 타입과 빈 `CrowdDensityLayer` 자리만 둡니다. 데이터가 들어오면 `{ zoneId, level: "low" | "medium" | "high", isSimulated: boolean, observedAt }`로 받아 Green/Yellow/Red로 칠합니다. 시뮬레이션 데이터는 반드시 `isSimulated: true`로 구분합니다.
- **이동 경로**: 출입문 → 공연장 경로를 `Vec2[]` 폴리라인으로 받아 그리는 `NavigationRouteLayer` 자리만 둡니다. 경로 계산 알고리즘은 이번 범위가 아닙니다.
- **공연장 내부**: `ParkBuilding.venueId`와 `modelUrl` 필드만 유지합니다. 클릭 시 "내부 보기 준비 중" 정도로 충분합니다.

## 13. 성능

**예산**
| 항목 | 목표 |
|---|---|
| 첫 화면 다운로드 (JS + park.json) | 5MB 이하 (park.json은 gzip 기준 1MB 이하 목표) |
| 공원 장면 드로우콜 | 30개 내외 |
| 삼각형 수 | 20만 개 이하 |
| 픽셀 비율 | `dpr={[1, 2]}`, drei `<PerformanceMonitor>`로 성능 저하 시 자동 하향 |
| 프레임 | 데스크톱 60fps, 최신 모바일 30fps 이상 |

**적용할 기법**: 레이어별 지오메트리 병합, 반복 객체 InstancedMesh, 정적 지오메트리 `useMemo`, 좌표 정밀도 축소(소수점 1~2자리)로 JSON 경량화, 언마운트 시 `dispose()`, 프레임 루프는 필요할 때만(`frameloop="demand"` 검토).

**측정 없이 달성을 주장하지 마세요.** 개발 모드에서 `renderer.info`(드로우콜·삼각형)와 FPS를 표시하는 디버그 오버레이(`?debug` 쿼리일 때만)를 두고, 측정한 브라우저·기기·수치를 보고서에 적습니다.

## 14. 폴더 구조 (권장)

```
ksponco/
├── src/
│   ├── app/                    # layout.tsx, page.tsx, globals.css
│   ├── components/
│   │   ├── scene/              # ParkCanvas(Client), CameraController, Lighting
│   │   ├── park/               # ParkGround, ParkBuildings, ParkRoads, ParkVegetation, ParkWater, PoiLabels
│   │   └── ui/                 # ParkHeader, FacilitySidebar, FacilityInfoPanel, LayerControls, CameraControls, MobileSheet
│   ├── hooks/                  # useParkData, useCameraAnimation
│   ├── lib/
│   │   ├── geo/                # projection.ts (빌드·클라이언트 공용), elevation.ts
│   │   └── geometry/           # shape/extrude/ribbon 빌더, 병합 유틸
│   ├── stores/parkStore.ts
│   └── types/park.ts
├── scripts/park/
│   ├── fetch-osm.mjs           # Overpass + 백오프 + 캐시
│   ├── extract-pdf-shapes.py   # 안내도 PDF 벡터 추출 개선
│   ├── align.mjs               # 기준점 → 아핀 변환, 잔차 리포트
│   └── build-park.mjs          # 병합 → public/data/park.json, facilities.json
├── public/data/                # park.json, facilities.json (커밋)
├── data/                       # 원천 데이터 (기존 유지, osm_raw.json 캐시 추가)
├── docs/
│   ├── data-sources.md         # 신규: 출처·라이선스·신뢰도·정렬 오차
│   └── spec/
└── assets/                     # ⚠️ 이번 작업에서 사용 금지, git 제외
```

`docs/spec/boilerplate.md`의 폴더 구조는 이 구조로 대체합니다. 구현하면서 더 나은 구조가 있으면 바꿔도 되지만, 바꾼 이유를 README에 적으세요.

## 15. 작업 순서

각 단계가 끝날 때마다 **확인 방법**을 실제로 수행하고 결과를 보고하세요. 다음 단계로 넘어가기 전에 빌드가 깨지지 않아야 합니다.

| 단계 | 작업 | 확인 방법 |
|---|---|---|
| 1 | 저장소 정리: `git init`, `.gitignore`(`node_modules`, `.next`, `.env*`, `assets/`), Next.js + TS + Tailwind + R3F + drei + zustand 설치 | `npm run dev`에서 빈 캔버스, `npm run build` 통과 |
| 2 | `fetch-osm.mjs` 실행 → `data/park/osm_raw.json` 캐시. 실패 시 원인과 대안 보고 | 캐시 파일의 피처 수를 레이어별로 출력 |
| 3 | `projection.ts` + 단위 테스트. OSM만으로 경계·건물·도로·수계를 그린 **첫 3D 장면** | 브라우저에서 공연장들이 서로 올바른 방향·거리에 있는지 확인 |
| 4 | 안내도 PDF 벡터 개선 → 기준점 정렬(잔차 리포트) → 지면 레이어 교체 | RMS 오차 수치, OSM 건물과 지면 레이어가 겹치는 스크린샷 |
| 5 | POI(출입문·주차장·역·잔디마당) + 기관 CSV 연결 → `facilities.json` | 주차구역 11곳과 CSV 구역명이 1:1로 맞는지 출력 |
| 6 | 인터랙션: hover, click, 카메라 이동, 정보 패널, 검색, 레이어 토글 | 주요 공연장 5곳 각각 클릭·검색 동작 |
| 7 | 시각 스타일, 반응형(모바일 하단 시트), 로딩·에러 처리, 출처 표기 | 데스크톱·모바일 폭 스크린샷 |
| 8 | 성능 측정과 최적화, `docs/data-sources.md`, README | 측정 수치표, `npm run build`·`tsc --noEmit`·`npm run lint` 통과 |

**일정 가이드:** 공모전 마감(12/1 18:00) 전에 다른 기능과 기획서 작업이 남아 있으므로, **3단계까지는 가능한 한 빨리** 끝내 "실제 좌표의 3D 공원이 뜨는 상태"를 먼저 확보하세요. 이후 단계는 이 상태를 계속 유지하면서 개선합니다.

## 16. 반드시 지킬 규칙

1. 실제 데이터를 우선 사용합니다. 임의로 건물·시설 위치를 만들어 배치하지 않습니다.
2. 모든 피처에 출처(`source`)와 신뢰도(`confidence`)를 기록합니다. 추정치는 UI와 문서에서 "추정"으로 표시합니다.
3. 좌표 변환은 `projection.ts` 하나로 모든 데이터에 동일하게 적용합니다.
4. 3D 장면 컴포넌트와 UI 컴포넌트를 분리합니다.
5. TypeScript 타입을 명확히 정의합니다(`any` 금지).
6. 향후 기능을 위한 구조는 "자리"만 두고, 미리 구현하지 않습니다.
7. 사용하지 않는 라이브러리를 추가하지 않습니다.
8. `assets/` 폴더와 Blender 관련 작업은 건드리지 않습니다. 존재하지 않는 GLB를 참조하지 않습니다.
9. 실제로 실행 가능한 코드를 작성하고, 각 단계 후 빌드와 타입 검사를 수행합니다.
10. 확인하지 않은 데이터나 구현 결과를 완료했다고 주장하지 않습니다. 실패한 것은 실패했다고 보고합니다.
11. 데이터가 부족하면 확보 가능한 대안과 정확도 한계를 설명합니다.
12. 외부 서비스에 사용자 개인정보(이름, 이메일 등)를 보내지 않습니다. API 키가 필요한 작업은 키를 요청하고 멈춥니다(키를 코드에 하드코딩하거나 커밋하지 않습니다).
13. 배포(Vercel 등 외부 공개)는 사용자에게 확인을 받은 뒤 진행합니다.

## 17. 최종 산출물

1. 실제 올림픽공원 지리 데이터 기반 3D 웹사이트 (`npm run dev`로 로컬 실행 가능)
2. 전체 공원을 탐색하는 인터랙티브 카메라
3. 실제 위치에 배치된 주요 공연장·출입문·주차장·역
4. 도로·산책로·녹지·호수·광장 표현
5. 시설 선택, 정보 표시, 검색, 레이어 제어
6. 유지보수 가능한 컴포넌트 구조와 재실행 가능한 데이터 빌드 스크립트
7. 혼잡도·경로·공연장 내부를 끼워 넣을 수 있는 구조
8. `README.md`: 설치, 실행, 데이터 재생성(`node scripts/park/...`) 방법
9. `docs/data-sources.md`: 데이터 출처·라이선스, 레이어별 원천, 정렬 방법과 RMS 오차, 추정 데이터 목록, 알려진 한계

## 18. 완료 보고 형식

작업을 마치면 다음을 보고하세요.
- 완료한 단계와 각 단계의 확인 결과 (수치·스크린샷 경로)
- 실행한 검사 명령과 결과 (`npm run build`, `tsc --noEmit`, `npm run lint`)
- 측정한 성능 수치 (브라우저, 기기, FPS, 드로우콜, 삼각형 수, 다운로드 크기)
- 확보하지 못한 데이터, 추정으로 처리한 항목, 알려진 오차
- 다음에 하면 좋은 작업

## 19. 작업 시작

지금 바로 시작하세요.
1. 먼저 3절의 기존 자료(`data/park/pdf_shapes.json`, 안내도 PNG, `docs/spec/design.md`)를 확인합니다.
2. 15절 1단계부터 순서대로 진행합니다.
3. 계획만 제시하지 말고, 실제로 동작하는 웹사이트를 만드는 것을 목표로 합니다.
4. 실제 데이터 확보에 실패하면 임의 데이터를 실제 데이터처럼 쓰지 말고, 한계를 명확히 보고합니다.
