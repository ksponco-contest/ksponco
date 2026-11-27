# 올림픽공원 커뮤니티

올림픽공원 방문객이 공연 전후의 동행, 현장 정보, 분실물과 사람 찾기를 나누는 MVP다. 화면 제목은 **`지금 올림픽공원은...`** 이며 하단 `커뮤니티` 탭에서 연다.

## 현재 기능 계약

- 회원가입·로그인·사용자 계정은 없다. 글과 댓글은 누구나 읽는다.
- 글은 닉네임과 6~64자 게시글 비밀번호로 작성하고, 같은 비밀번호로 수정·삭제한다.
- 댓글도 닉네임과 6~64자 댓글 비밀번호로 작성하고, 같은 비밀번호로 삭제한다.
- 작성 폼은 빠진 비밀번호와 불일치 이유를 폼 안의 빨간 문구로 알린다. 작성한 내용이 있으면 배경·닫기·그만두기 전에 폐기 여부를 다시 묻는다.
- 비밀번호는 Node `scrypt`와 항목마다 다른 salt로 해시하며 평문은 DB나 응답에 남기지 않는다.
- 오픈채팅 링크는 선택 사항이다. 공개 글과 댓글에 전화번호는 쓸 수 없다.
- 게시글 카드는 공유 가능한 `/community/[id]` 상세 페이지로 이동한다.
- 좋아요, 인기글 고정과 서비스 내부 1:1 채팅은 MVP 범위에 없다.

## 게시판과 만료

| 화면 | 저장 값 | 필수 정보 | 자동 만료 |
|---|---|---|---|
| 찾아요 · 일행 놓침 | `찾아요` / `일행` | 장소, 시각 | 작성 후 24시간 |
| 찾아요 · 분실물 | `찾아요` / `분실` | 장소, 시각 | 작성 후 7일 |
| 찾아요 · 인연 찾기 | `찾아요` / `인연` | 공연 ID 또는 공연명 | 작성 후 14일 |
| 같이 가요 | `동행` | 공연, 공연 날짜 | 공연 다음 날 서울 자정 |
| 대기 꿀팁 | `꿀팁` | 공연장 | 만료 없음 |

상단 순서는 `찾아요 → 같이 가요 → 대기 꿀팁`이다. 찾아요 안에서는 `전체 → 일행 놓침 → 분실물 → 인연 찾기`로 좁혀 본다. 장소가 필요한 글에도 공연을 선택적으로 태그할 수 있고, 이름 없는 지도 도형은 선택지에서 제외한다.

## 사용자 흐름

```mermaid
flowchart LR
  A[커뮤니티 목록] --> B[/community/id 상세]
  A --> C[닉네임 + 게시글 비밀번호로 작성]
  B --> D[게시글 비밀번호로 수정/삭제]
  B --> E[공개 댓글 열람]
  E --> F[닉네임 + 댓글 비밀번호로 작성]
  F --> G[댓글 비밀번호로 삭제]
```

같은 글이나 댓글의 비밀번호를 5번 틀리면 접속 주소 또는 브라우저 토큰 기준으로 15분 동안 추가 시도를 막는다. 정상 비밀번호가 확인되면 실패 기록을 지운다. 이전 버전의 글은 기존 브라우저 토큰 해시(`authorKey`)로 계속 관리할 수 있다.

댓글 신고가 3회 쌓이면 공개 목록에서 숨긴다. 글을 삭제하면 SQLite 외래 키로 댓글도 함께 삭제된다.

## 코드 구조

| 책임 | 파일 |
|---|---|
| 목록·작성 UI | `src/features/community/Board.tsx` |
| 상세·수정·삭제 UI | `src/features/community/PostPage.tsx` |
| 댓글 UI | `src/features/community/Comments.tsx` |
| 브라우저 HTTP 상태 | `src/features/community/client.ts` |
| 글·댓글 검증과 속도 제한 | `src/lib/community/post.ts` |
| 비밀번호 해시와 대입 제한 | `src/lib/community/password.ts` |
| 게시글 HTTP 처리 | `src/server/community/handle.ts` |
| 댓글 HTTP 처리 | `src/server/community/comments.ts` |
| SQLite 조회·저장 | `src/server/community/db.ts` |
| 순차 DB 마이그레이션 | `src/server/community/migrate.ts` |

## HTTP 계약

모든 JSON 응답은 `Cache-Control: no-store`다.

| 경로·메서드 | 기능 | 주요 실패 |
|---|---|---|
| `GET /api/park/community?board=...` | 목록 | 잘못된 게시판·유형 `400` |
| `GET /api/park/community?id=...` | 상세 | 없거나 만료·숨김 `404` |
| `POST /api/park/community` | 비밀번호 글 작성 | 검증 `400`, 도배 `429` |
| `PUT /api/park/community?id=...` | 글 비밀번호로 수정 | 불일치 `403`, 대입 차단 `429` |
| `DELETE /api/park/community?id=...` | 글 비밀번호로 삭제 | 불일치 `403`, 대입 차단 `429` |
| `PATCH /api/park/community?id=...` | 신고 | 대상 없음 `404` |
| `GET /api/park/community/[id]/comments` | 댓글 목록 | 글 없음 `404` |
| `POST /api/park/community/[id]/comments` | 비밀번호 댓글 작성 | 검증 `400`, 도배 `429` |
| `DELETE .../comments/[commentId]` | 댓글 비밀번호로 삭제 | 불일치 `403`, 대입 차단 `429` |
| `PATCH .../comments/[commentId]` | 댓글 신고 | 대상 없음 `404` |

응답에는 `passwordHash`와 `authorKey`를 포함하지 않는다.

## SQLite 데이터와 마이그레이션

기본 경로는 `var/community.db`이고 `PARK_COMMUNITY_DB`로 바꿀 수 있다. `post`와 `comment`는 각각 자기 `passwordHash`를 가진다. `community_migration` 원장으로 기존 파일을 버리지 않고 순차 변경한다.

1. `001_current_post`: 기존 게시글 스키마 보장
2. `002_post_owner_and_comment`: 게시글 관리 열과 댓글 테이블 추가
3. `003_local_auth`: 철회된 로컬 로그인 단계의 원장 호환 이름. 새 DB에는 인증 테이블을 만들지 않는다.
4. `004_anonymous_comments`: 댓글 비밀번호 열을 추가하고 철회된 사용자·세션 테이블과 소유자 열을 제거한다.

Docker 프로덕션은 `./var:/app/var` 볼륨이 전제다. 이 볼륨이 없으면 컨테이너를 다시 만들 때 글과 댓글이 사라진다.

## 검증

```sh
npm test
npx tsc --noEmit
npm run lint
npm run build
PARK_SCREENSHOT_DIR=/tmp/community-e2e node scripts/park/verify-community.mjs
```

브라우저 검증은 데스크톱·모바일 중앙 정렬, 카드 높이, 이름 없는 장소 제외와 비밀번호 글 작성 → 상세 URL → 익명 댓글 작성·삭제 → 글 수정·삭제를 실제 API·SQLite까지 왕복한다.

## 의도적으로 제외한 기능

- 좋아요·핫 게시글: 초기 트래픽에서는 순위를 만들 신호가 부족해 최신순만 유지한다.
- 내부 1:1 채팅: 차단, 신고, 보관기간과 개인정보 처리 기준 없이 메시지만 추가하지 않는다. 현재는 선택적 오픈채팅 링크를 사용한다.
- 중첩 답글·이미지·멘션·알림: MVP 댓글은 한 단계 텍스트만 지원한다.
- 관리자 고정: 운영자 권한과 관리 화면이 생긴 뒤 공식 공지에만 검토한다.

## 남은 운영 위험

- 글·댓글 도배 및 비밀번호 실패 기록은 프로세스 메모리다. 서버를 여러 대로 늘리면 공유 저장소가 필요하다.
- 신고자 식별과 중복 신고 방지가 없어 한 사람이 세 번 신고할 수 있다.
- 사람 찾기 글의 제3자 개인정보를 자동으로 완전히 판별하지 못한다.
- 비밀번호 찾기·변경은 없다. 잊으면 해당 글이나 댓글을 관리할 수 없다.
