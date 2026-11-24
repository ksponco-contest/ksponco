# 보일러플레이트 구현 설계 (v0.1, 2026-11-23)

> 목표: **브라우저에서 직접 열어볼 수 있는 첫 동작 버전.** 공원 3D 지도 → KSPO DOME 진입 → 좌석 선택 → 좌석 시점까지 한 번에 이어지는 뼈대를 만들어요.
> 상위 설계: [`design.md`](design.md)

---

## 1. 완료 기준 (이게 되면 보일러플레이트 끝)
`npm run dev` 실행 후 `http://localhost:3000`에서, 그리고 Vercel 미리보기 URL에서:

1. **공원 지도**: 안내도 기반 로우폴리 올림픽공원이 보여요(녹지·호수·광장·산책로·주요 건물). 드래그로 회전, 핀치나 휠로 확대할 수 있어요.
2. **라벨**: 공연장 5곳, 출입문, 주차장 위치에 라벨이 떠요.
3. **진입**: KSPO DOME을 탭하면 카메라가 날아가면서 내부 장면으로 전환돼요(1초 안팎).
4. **내부**: 지붕이 열린 KSPO DOME 내부 스탠드와 무대(엔드 스테이지 프리셋 1개)가 보여요.
5. **좌석 선택**: 좌석 약 1.4만 석이 `InstancedMesh`로 그려지고, 탭하면 강조돼요. 하단 패널에 좌석 정보(임시 ID)가 표시돼요.
6. **좌석 시점**: "이 자리에서 보기"를 누르면 그 좌석 눈높이에서 무대를 바라보는 시점으로 이동해요. "뒤로"를 누르면 돌아와요.
7. **성능**: 최신 아이폰·갤럭시 사파리/크롬에서 30fps 이상. 첫 화면 다운로드 5MB 이하, KSPO DOME 3MB 이하.

**보일러플레이트에서 제외**(이후 단계): 실제 공연 API 연동, 혼잡도, 분산 안내, 커뮤니티, 로그인, 좌석 번호(블록·열·번호) 체계.

---

## 2. 전체 구조

```
[오프라인 빌드 파이프라인]                         [Next.js 웹 앱]
안내도 PDF ──extract-pdf-shapes.py─┐
OSM ─────────fetch-osm.mjs─────────┼─▶ build-park.mjs ─▶ public/data/park.json ─▶ ParkScene
                                   │
KSPO DOME DAE ─assimp─▶ GLB ─▶ Blender 스크립트 ─┬─▶ public/models/kspodome.glb ─▶ VenueScene
                                                 └─▶ public/data/venues/kspodome/seats.json ─▶ Seats
```

- **빌드 파이프라인은 내 컴퓨터에서 한 번 돌리고**, 결과물(JSON, GLB)만 `public/`에 커밋해요.
- 웹 앱은 그 정적 파일을 불러오기만 해요. 서버도 DB도 필요 없어서, 보일러플레이트는 Vercel에 정적 배포만 하면 돼요.

---

## 3. 폴더 구조

```
ksponco/
├─ app/
│  ├─ layout.tsx
│  ├─ page.tsx                     # 메인: <Experience/> 하나
│  └─ globals.css
├─ components/
│  ├─ Experience.tsx               # <Canvas> 1개 + 모드별 장면 전환 + UI 오버레이
│  ├─ three/
│  │  ├─ CameraDirector.tsx        # 모드·선택 변화 → 카메라 이동(camera-controls)
│  │  ├─ park/ParkScene.tsx        # park.json → 지면 레이어 + 건물 + 라벨
│  │  ├─ park/ParkLayer.tsx        # 레이어 하나(녹지 등)를 병합 지오메트리 1개로
│  │  ├─ park/Buildings.tsx
│  │  ├─ park/PoiLabels.tsx        # drei <Html>, 줌 레벨에 따라 표시
│  │  ├─ venue/VenueScene.tsx      # useGLTF(kspodome.glb) + Stage + Seats
│  │  ├─ venue/Seats.tsx           # InstancedMesh, 클릭 선택, 색 강조
│  │  └─ venue/Stage.tsx           # 무대 프리셋 (코드 생성)
│  └─ ui/
│     ├─ TopBar.tsx
│     ├─ StepBar.tsx               # 공원 → 공연장 → 좌석 → 시점
│     └─ SeatPanel.tsx
├─ lib/
│  ├─ store.ts                     # zustand: mode, selectedVenue, selectedSeat
│  ├─ types.ts                     # ParkData, Poi, Venue, Seat
│  └─ geo.ts                       # 위경도 ↔ 로컬 미터 변환
├─ public/
│  ├─ data/park.json
│  ├─ data/venues/kspodome/seats.json
│  └─ models/kspodome.glb
├─ scripts/
│  ├─ park/extract-pdf-shapes.py   # PDF 벡터 → 분류된 폴리곤
│  ├─ park/fetch-osm.mjs           # Overpass, 재시도·백오프 포함
│  ├─ park/build-park.mjs          # PDF 정렬 + OSM 병합 → park.json
│  └─ venue/kspodome/
│     ├─ 01_convert.sh             # assimp DAE→GLB, gltf-transform dedup/flatten/join
│     ├─ 02_blender_build.py       # 좌석·지붕 분리, 단순화, 재질 정리, GLB 내보내기
│     ├─ 03_extract_seats.py       # 좌석 좌표·방향 → seats.json
│     └─ 04_optimize.sh            # gltf-transform meshopt + 텍스처 압축
├─ assets/                         # ⚠️ git 제외: 원본·작업 파일 (수백 MB)
├─ data/                           # 원천 데이터 (CSV, pdf_shapes.json 등)
└─ docs/
```

---

## 4. 좌표계 (가장 먼저 고정할 약속)
- **단위는 미터.** three.js 기본 규약대로 **Y축이 위**, X는 동쪽(+), Z는 남쪽(+)이에요.
- **원점은 KSPO DOME 중심**(지면 높이 0). 공연장 GLB와 공원 장면이 같은 좌표를 쓰기 때문에, 돔 내부로 들어가도 위치가 어긋나지 않아요.
- 위경도 → 미터는 원점 기준 등장방형 근사로 계산해요(공원 크기 약 1.5km라 오차는 무시할 수 있어요).
  - `x = (lon − lon0) × 111320 × cos(lat0)`
  - `z = −(lat − lat0) × 110540`
- **PDF 좌표 → 미터**: 기준점 3곳을 OSM 좌표와 짝지어 아핀 변환 행렬을 구해요(`build-park.mjs`). 기준점 후보는 KSPO DOME 중심, 88호수 중심, 평화의광장 중심이에요.

---

## 5. 데이터 계약 (`lib/types.ts`)
```ts
type LayerKind = 'grass' | 'water' | 'plaza' | 'path' | 'ground';

interface ParkData {
  version: 1;
  bounds: { minX: number; minZ: number; maxX: number; maxZ: number };
  layers: { kind: LayerKind; polygons: [number, number][][] }[];   // 미터, [x, z]
  buildings: { id: string; name?: string; footprint: [number, number][]; height: number; venueId?: string }[];
  pois: Poi[];
}
interface Poi {
  id: string;                       // 'gate_N1', 'parking_P1A', 'venue_kspodome'
  kind: 'gate' | 'parking' | 'venue' | 'station' | 'landmark';
  name: { ko: string; en?: string };
  position: [number, number];       // [x, z]
}
interface Seat {
  id: number;                       // 보일러플레이트에서는 임시 순번
  position: [number, number, number];   // 좌석 쿠션 중심, 미터
  facing: [number, number, number];     // 앉았을 때 정면 방향 (단위 벡터)
  tier: 1 | 2 | 3;
  // 이후 단계: block, row, number
}
```
- `seats.json`은 용량을 줄이려고 **열 단위 배열**(`{ x: [...], y: [...], z: [...], fx: [...], ... }`)로 저장해요. 1.4만 석 기준 약 300KB 예상이에요.

---

## 6. 렌더링 설계

### 6.1 Canvas와 장면 전환
- **`<Canvas>`는 1개만** 두고 그 안에서 `mode`(`'park' | 'venue' | 'seat'`)에 따라 장면을 바꿔요. 캔버스를 다시 만들면 WebGL 컨텍스트가 재생성돼서 느려요.
- `venue` 모드에서는 공원 장면을 숨기지만 메모리에는 남겨둬요. 그래서 돌아올 때 즉시 보여요.
- KSPO DOME GLB는 **처음 진입할 때 불러오는 지연 로딩**이에요(`<Suspense>` + 로딩 표시). 공원 화면에서 돔 위로 손가락을 올리면 미리 불러오는(`useGLTF.preload`) 것도 고려해요.

### 6.2 카메라 (`CameraDirector`)
- drei의 `<CameraControls>`(camera-controls 라이브러리)를 써요. `setLookAt(..., true)` 한 줄로 부드러운 비행 전환이 돼요.
| 모드 | 카메라 |
|---|---|
| park | 공원 전체를 비스듬히 내려다보는 시점(45°). 회전·확대 허용, 지면 아래로 못 내려가게 제한 |
| venue | 돔 상공에서 내부를 내려다보는 시점. 돔 중심 기준 회전 |
| seat | 좌석 위치 + 눈높이 1.15m(앉은 키), 무대 중심을 바라봄. 고개 돌리기만 허용(이동 잠금) |

### 6.3 공원 장면 (`ParkScene`) — 드로우콜 최소화가 핵심
- 레이어마다 폴리곤을 `ShapeGeometry`(지면)나 `ExtrudeGeometry`(건물)로 만든 뒤 **`mergeGeometries`로 레이어당 메시 1개**로 합쳐요. 목표 드로우콜은 30개 이하예요.
- 지면 레이어는 겹침 깜빡임(z-fighting)을 막으려고 높이를 1~5cm씩 다르게 줘요(ground 0 < grass < plaza < path < water).
- 건물은 OSM 높이로 돌출시키고, 색은 안내도 팔레트를 따라요. 공연장 건물에는 `userData.venueId`를 넣어서 클릭 대상으로 써요.
- 재질은 `MeshLambertMaterial` 또는 `MeshStandardMaterial`(roughness 1). 그림자는 모바일에서 끄거나, 태양광 하나에 해상도를 낮춰서 써요.
- 라벨은 drei `<Html>`이에요. 화면에 동시에 20개 이하로 제한하고, 줌 레벨이 낮으면 공연장만 보여줘요.

### 6.4 공연장 장면 (`VenueScene`)
- `kspodome.glb`는 **좌석이 빠진 건물 구조만** 담아요(스탠드, 통로, 출입구, 안내판, 지붕). 지붕은 별도 노드로 두고 내부를 볼 때 숨겨요.
- **좌석(`Seats.tsx`)**
  - `InstancedMesh` 1개(인스턴스 1.4만 개), 저폴리 의자 지오메트리(삼각형 20~40개).
  - 클릭하면 레이캐스트로 `instanceId`를 얻고, `setColorAt`으로 강조해요. 레이캐스트 비용이 크면 BVH(three-mesh-bvh)를 붙여요.
  - 층별 기본색: 1층 노랑, 2층 주황, 최상단 빨강. 원본 색을 살려요.
- **무대(`Stage.tsx`)**: 엔드 스테이지 프리셋 1개를 코드로 생성해요(박스 + LED 스크린 판). 무대 중심 좌표가 좌석 시점의 바라보는 지점이 돼요.

### 6.5 UI 오버레이
- 캔버스 위에 Tailwind로 그린 HTML 레이어예요. 상단 바(뒤로·제목), 하단 **단계 바**(공원 → 공연장 → 좌석 → 시점, 레퍼런스 릴스와 같은 흐름), 좌석 패널(좌석 정보, "이 자리에서 보기").
- 모바일 우선 레이아웃이에요. 하단 시트는 엄지가 닿는 위치에 둬요.

### 6.6 성능 예산
| 항목 | 예산 |
|---|---|
| 첫 화면 다운로드 (JS + park.json) | 5MB 이하 |
| kspodome.glb | 3MB 이하 (meshopt 압축) |
| 공원 드로우콜 / 삼각형 | 30개 이하 / 20만 개 이하 |
| 공연장 드로우콜 / 삼각형 | 60개 이하 / 50만 개 이하 |
| 픽셀 비율 | `dpr={[1, 2]}`, 성능이 떨어지면 drei `<PerformanceMonitor>`로 자동 하향 |

---

## 7. 에셋 파이프라인 상세

### 7.1 공원 (`scripts/park/`)
1. `extract-pdf-shapes.py`: 프로토타입은 이미 완료했어요(`data/park/pdf_shapes.json`). 남은 작업:
   - 베지어 곡선 샘플링(현재는 끝점만 연결)
   - 겹친 조각 합치기
   - 분류 규칙 다듬기(녹지 / 수계 / 광장 / 산책로 / 기타)
2. `fetch-osm.mjs`: Overpass로 건물·공원·수계·주차장·보행로를 받아요. **서버가 혼잡할 때를 대비해 지수 백오프로 재시도**하고, 결과를 `data/park/osm_raw.json`에 캐시해서 한 번만 받아요.
3. `build-park.mjs`: PDF 지면 레이어를 기준점 3곳으로 정렬 → OSM 건물(높이 포함)과 합치기 → POI(출입문 11곳, P1A~P11, 공연장 5곳, 지하철역 3곳)를 붙여서 `public/data/park.json`으로 출력해요.

### 7.2 KSPO DOME (`scripts/venue/kspodome/`)
1. `01_convert.sh` — **완료**: assimp로 DAE → GLB, gltf-transform으로 dedup → flatten → join. 결과는 `assets/work/kspodome_joined.glb`(메시 57개).
2. `02_blender_build.py`
   - 좌석 재질 메시(`yellow_chair__*`, `chair_orange`, `material_3`, `red_charir` 등)를 **제거**해요. 좌석은 코드로 다시 그려요.
   - 지붕·외피(`외부`, `dome_rec`, `metal`, `material_13` 등)는 `roof` 노드 하나로 묶어요.
   - 나머지 구조물은 Decimate로 단순화하고, 작은 부품(볼트, 손잡이 등)은 크기 기준으로 제거해요.
   - 재질을 우리 팔레트 8~10개로 통일해요(텍스처 없이 단색).
   - 원점을 돔 중심으로 옮기고 미터 단위, Y-up으로 내보내요.
3. `03_extract_seats.py`: 좌석 객체마다 중심 좌표와 정면 방향(돔 중심을 향하는 수평 벡터)을 계산해서 `seats.json`으로 저장해요. 1층·2층 좌석 재질 구분이 맞는지 렌더로 검증해요.
4. `04_optimize.sh`: `gltf-transform meshopt`(+ 필요하면 simplify) → `public/models/kspodome.glb`. 3MB를 넘으면 2단계의 단순화를 더 강하게 해요.

**검증 방법**: 각 단계마다 Blender로 미리보기 PNG를 렌더해서 확인해요. 웹에 올린 뒤에는 브라우저 스크린샷으로 확인해요.

---

## 8. 구현 순서 (보일러플레이트 1.5~2일)
| 순서 | 작업 | 확인 방법 |
|---|---|---|
| 1 | Next.js 프로젝트 생성, R3F·drei·zustand·Tailwind 설치, `.gitignore`에 `assets/` 추가, git 초기화 | `npm run dev`에서 회전하는 박스 |
| 2 | `extract-pdf-shapes.py` 개선 → 임시 아핀 정렬 → `park.json` v0 (OSM 없이 PDF만) | 브라우저에서 평면 공원 지도 |
| 3 | `ParkScene` + 카메라 + POI 라벨 | 회전·확대, 라벨 |
| 4 | `fetch-osm.mjs` + 건물 돌출 + 기준점 정렬 | 공연장 건물이 제자리에 서 있음 |
| 5 | KSPO DOME 02~04 단계 → `kspodome.glb` + `seats.json` | Blender 렌더 + 용량 확인 |
| 6 | `VenueScene` + 진입 전환 + `Seats` 선택 | 탭으로 진입, 좌석 강조 |
| 7 | 좌석 시점 모드 + 단계 바 UI | "이 자리에서 보기" 동작 |
| 8 | Vercel 배포 → 휴대폰에서 확인, 성능 측정 | 미리보기 URL |

- 2번(PDF만 쓰는 공원)을 먼저 하는 이유: OSM 서버가 혼잡해도 작업이 막히지 않게 하려고요. 실제로 오늘 Overpass가 과부하로 응답하지 않았어요.
- 5번(Blender 작업)은 2~4번과 독립적이라, 시간이 걸리는 렌더나 변환을 백그라운드로 돌려두고 병행할 수 있어요.

## 9. 위험과 대응
| 위험 | 대응 |
|---|---|
| PDF와 OSM 정렬이 잘 안 맞음 | 기준점을 5곳으로 늘리고, 지면 레이어는 PDF를 우선. 건물만 OSM 위치를 써요 |
| KSPO DOME 경량화가 3MB를 넘음 | 안 보이는 부품(지붕 안쪽 트러스, 후면 설비)을 삭제하고, 스탠드는 저폴리 프록시로 교체 |
| 좌석 1.4만 개의 레이캐스트가 느림 | three-mesh-bvh 또는 블록 단위 1차 선택 → 블록 안에서 좌석 선택 |
| 모바일 웹뷰 메모리 부족 | 공원과 공연장 동시 메모리 사용량 측정. 필요하면 공원 장면 해제 |
| Overpass 서버 혼잡 | 캐시 파일 커밋, 미러 서버, 백오프 재시도 |
