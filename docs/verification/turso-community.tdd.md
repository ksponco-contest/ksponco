# Turso 커뮤니티 DB 전환 TDD 기록

## 범위

별도 계획 파일 없이 대화에서 승인된 다음 흐름을 검증했다.

- 로컬 개발과 테스트는 기존 파일 SQLite를 유지한다.
- Vercel은 `TURSO_DATABASE_URL`과 `TURSO_AUTH_TOKEN`으로 Turso를 사용한다.
- Vercel에서 설정이 빠지거나 한쪽만 있으면 임시 SQLite로 대체하지 않는다.
- 원격 스키마 준비는 요청 처리 중이 아니라 `npm run db:setup`으로 한 번 실행한다.
- 게시글·댓글 CRUD와 예시 글 초기화가 비동기 원격 저장소에서도 동작한다.

## RED → GREEN

| 단계 | 명령 | 실제 결과 |
|---|---|---|
| RED | `node --test scripts/park/community-turso.test.mjs` | `ERR_MODULE_NOT_FOUND: src/server/community/turso.ts`, exit 1 |
| GREEN | `node --test scripts/park/community-turso.test.mjs` | 4 pass / 0 fail |
| 회귀 | `npm test` | 154 pass / 0 fail |
| 타입 | `npx --no-install tsc --noEmit` | exit 0 |
| 린트 | `npm run lint` | exit 0 |
| 빌드 | `npm run build` | Next.js 16.4.6 프로덕션 빌드 성공 |
| 커버리지 | `node --experimental-test-coverage --test scripts/park/community*.test.mjs` | 101 pass / 0 fail, 전체 line 92.11% · branch 90.55% · functions 82.35% |
| 원격 DB | `npm run db:setup` 후 원격 카운트·런타임 목록 조회 | 테이블 3개, migration 1개, 예시 글 6개. 재실행 후에도 6개 유지 |

체크포인트 커밋은 RED `968e07f`, GREEN `42822ee`, 보강 테스트 `cd72512`다.

## 테스트 보장

| 보장 | 테스트 |
|---|---|
| Turso URL·토큰은 함께 있어야 하고 Vercel은 로컬 DB로 폴백하지 않는다 | `community-turso.test.mjs` 설정 테스트 |
| 새 스키마를 두 번 적용해도 원장·테이블·인덱스·댓글 cascade가 중복되지 않는다 | `community-turso.test.mjs` 스키마 테스트 |
| 원격 게시글·댓글 생성, 조회, 수정, 삭제, 신고가 비동기로 동작한다 | `community-turso.test.mjs` CRUD 테스트 |
| 예시 글은 빈 원격 DB에 한 번만 생성된다 | `community-turso.test.mjs` seed 테스트 |
| 기존 API가 비동기 저장소를 기다린 뒤 응답한다 | `community-api.test.mjs`, `community-comments.test.mjs` 비동기 저장소 테스트 |

## 보안·미검증 범위

- 쿼리 값은 모두 바인딩하고 Turso 토큰은 서버 환경변수에서만 읽는다. `npm audit --omit=dev`는 취약점 0건이었다.
- 실제 Turso 인스턴스에서 스키마 생성과 재실행, 원격 조회를 검증했다. 런타임 목록은 찾아요 3개·동행 1개·꿀팁 2개를 반환했다. 비밀 값은 출력하지 않았다.
- 기존 `var/community.db`의 글은 자동 이전하지 않는다. 원격 DB에는 공개 예시 글만 초기화한다.
- 도배·비밀번호 실패 제한은 기존처럼 Vercel 인스턴스 메모리에 있다. 여러 인스턴스에 분산된 공격을 막는 전역 제한은 별도 저장소가 필요하다.
