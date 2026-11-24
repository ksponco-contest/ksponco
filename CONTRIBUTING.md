# 기여 규칙

## 개발 환경

```sh
docker compose up   # http://localhost:3000
```

Node 24와 Python 3.11이 설치되어 있으면 Docker 없이 `npm ci && npm run dev`로도 실행할 수 있습니다. 자세한 내용은 [README](README.md)를 참고합니다.

## 브랜치

- `main`은 항상 빌드되는 상태를 유지합니다.
- 작업은 `feat/<기능>`, `fix/<버그>`, `docs/<문서>` 브랜치에서 하고 PR로 합칩니다.
- 기능 하나에 브랜치 하나, 가능하면 커밋도 기능 단위로 나눕니다.

## 커밋 메시지

```
<type>(<scope>): <요약>

- 무엇을 왜 바꿨는지 한 줄씩
```

- 요약은 한국어, 50자 이내, 마침표 없이 씁니다.
- 본문은 선택이며, 이유가 코드만으로 드러나지 않을 때 씁니다.

| type | 용도 |
|---|---|
| `feat` | 새 기능 |
| `fix` | 버그 수정 |
| `refactor` | 동작 변화 없는 구조 변경 |
| `perf` | 성능 개선 |
| `style` | 색·레이아웃 등 시각 요소만 변경 |
| `data` | 데이터 파이프라인·생성 JSON·원본 데이터 |
| `model` | Blender 스크립트·GLB 모델 |
| `docs` | 문서 |
| `build` | Docker·패키지·빌드 설정 |
| `test` | 테스트 |
| `chore` | 기타 |

scope 예시: `terrain`, `buildings`, `trees`, `context`, `walk`, `visit`, `ui`, `docker`

```
feat(trees): 저폴리 수관 인스턴싱과 공원 전역 식재
fix(data): walk-network 실행 시 EPIPE 오류 수정
```

## 커밋 전 확인

```sh
npx tsc --noEmit
npm run lint
npm test
npm run build
```

`public/data`를 바꿨다면 `npm run data`(또는 `docker compose run --rm data`)로 다시 생성해 결과를 함께 커밋합니다. `.env`, `assets/`, 개인 도구 설정은 커밋하지 않습니다.
