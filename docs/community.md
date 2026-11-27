# 올림픽공원 커뮤니티

올림픽공원 방문객이 공연 전후의 동행, 현장 정보, 분실물과 사람 찾기를 나누는 기능이다. 화면 제목은 **`지금 올림픽공원은...`** 이며 하단 `커뮤니티` 탭에서 연다.

## 현재 기능 계약

- 글 목록과 상세는 로그인 없이 볼 수 있다.
- 비로그인 사용자는 닉네임과 6~64자 게시글 비밀번호로 글을 쓰고, 같은 비밀번호로 수정·삭제한다.
- 카카오 로그인 사용자는 게시글 비밀번호 없이 글을 쓰고 자기 계정의 글을 수정·삭제한다.
- 댓글 열람은 공개이고 작성·삭제는 카카오 로그인 사용자만 가능하다.
- 오픈채팅 링크는 선택 사항이다. 전화번호는 글과 댓글에 쓸 수 없다.
- 게시글 카드는 공유 가능한 `/community/[id]` 상세 페이지로 이동한다.
- 좋아요, 인기글 고정과 서비스 내부 1:1 채팅은 현재 범위에 없다.

카카오 로그인을 설정하지 않아도 익명 글 기능은 동작한다. 이 경우 로그인과 댓글 작성만 사용할 수 없다.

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
  A --> C[글 남기기]
  C --> D{카카오 세션}
  D -->|있음| E[계정 소유 글]
  D -->|없음| F[닉네임 + 게시글 비밀번호]
  B --> G[공개 댓글 열람]
  G --> H{로그인}
  H -->|있음| I[댓글 작성/본인 삭제]
  H -->|없음| J[카카오 로그인 안내]
```

### 게시글 소유권

새 글은 두 방식 중 하나로 소유권을 저장한다.

- 로그인 글: Better Auth 세션의 서버 사용자 ID를 `authorId`로 저장한다. 요청 본문이 보낸 사용자 ID는 믿지 않는다.
- 비로그인 글: 게시글 비밀번호를 Node `scrypt`와 무작위 salt로 해시해 `passwordHash`로 저장한다. 평문 비밀번호는 저장·응답하지 않는다.

비밀번호를 같은 글에서 5번 틀리면 세션 사용자, 프록시 접속 주소 또는 브라우저 토큰으로 식별한 시도를 15분간 막는다. 정상 비밀번호가 확인되면 실패 기록을 지운다. 이전 버전의 글은 기존 브라우저 토큰 해시(`authorKey`)로 계속 관리할 수 있다.

### 댓글 소유권

댓글의 닉네임과 소유권은 요청 본문이 아니라 로그인 세션에서 정한다. 누구나 목록을 볼 수 있지만 로그인 사용자만 작성하고 자기 댓글만 삭제할 수 있다. 신고 3회가 쌓인 댓글은 공개 목록에서 숨긴다. 글을 삭제하면 SQLite 외래 키로 댓글도 함께 삭제된다.

## 코드 구조

| 책임 | 파일 |
|---|---|
| 목록·작성 UI | `src/features/community/Board.tsx` |
| 상세·수정·삭제 UI | `src/features/community/PostPage.tsx` |
| 댓글 UI | `src/features/community/Comments.tsx` |
| 브라우저 HTTP 상태 | `src/features/community/client.ts` |
| 글·댓글 검증과 속도 제한 | `src/lib/community/post.ts` |
| 비밀번호 해시와 대입 제한 | `src/lib/community/password.ts` |
| Better Auth·카카오 세션 | `src/lib/auth.ts` |
| 게시글 HTTP 처리 | `src/server/community/handle.ts` |
| 댓글 HTTP 처리 | `src/server/community/comments.ts` |
| SQLite 조회·저장 | `src/server/community/db.ts` |
| 순차 DB 마이그레이션 | `src/server/community/migrate.ts` |
| 공유 DB·제한기 런타임 | `src/server/community/runtime.ts` |

## HTTP 계약

모든 JSON 응답은 `Cache-Control: no-store`다.

| 경로·메서드 | 기능 | 주요 실패 |
|---|---|---|
| `GET /api/park/community?board=...` | 목록 | 잘못된 게시판·유형 `400` |
| `GET /api/park/community?id=...` | 상세 | 없거나 만료·숨김 `404` |
| `POST /api/park/community` | 글 작성 | 검증 `400`, 도배 `429` |
| `PUT /api/park/community?id=...` | 소유자 수정 | 권한 없음 `403`, 대입 차단 `429` |
| `DELETE /api/park/community?id=...` | 소유자 삭제 | 권한 없음 `403`, 대입 차단 `429` |
| `PATCH /api/park/community?id=...` | 신고 | 대상 없음 `404` |
| `GET /api/park/community/[id]/comments` | 댓글 목록 | 글 없음 `404` |
| `POST /api/park/community/[id]/comments` | 로그인 댓글 작성 | 미로그인 `401`, 검증 `400` |
| `DELETE .../comments/[commentId]` | 본인 댓글 삭제 | 미로그인 `401`, 다른 사용자 `403` |
| `PATCH .../comments/[commentId]` | 댓글 신고 | 대상 없음 `404` |

응답에는 `passwordHash`, `authorId`, `authorKey`를 포함하지 않는다.

## SQLite 데이터와 마이그레이션

기본 경로는 `var/community.db`이고 `PARK_COMMUNITY_DB`로 바꿀 수 있다. `post`에는 기존 공개 필드와 함께 `authorId`, `passwordHash`, `updatedAt`이 있고, `comment`에는 `postId`, `authorId`, 닉네임, 본문, 신고 수와 작성 시각이 있다.

`community_migration` 원장으로 다음 순서를 한 번씩 적용한다.

1. `001_current_post`: 기존 게시글 스키마 보장
2. `002_post_owner_and_comment`: 소유권 열과 댓글 테이블·인덱스 추가

기존 글과 `authorKey`를 보존하며 반복 실행해도 중복 적용하지 않는다. Better Auth의 `user`, `session`, `account`, `verification` 테이블도 같은 SQLite 파일에 저장된다.

Docker 프로덕션은 `./var:/app/var` 볼륨이 전제다. 이 볼륨이 없으면 컨테이너를 다시 만들 때 글·댓글·로그인 세션이 사라진다.

## 카카오 로그인 설정

```env
BETTER_AUTH_URL=http://localhost:3000
BETTER_AUTH_SECRET=32자-이상의-무작위-문자열
KAKAO_CLIENT_ID=...
KAKAO_CLIENT_SECRET=...
```

Kakao Developers에는 `{BETTER_AUTH_URL}/api/auth/callback/kakao`를 Redirect URI로 등록한다. 기본 이메일 scope는 요청하지 않고 닉네임·프로필 이미지만 요청한다. Better Auth의 필수 email 열에는 카카오 ID 기반 내부 placeholder를 넣으며 사용자에게 노출하거나 메일 발송에 사용하지 않는다.

## 검증

```sh
npm test
npx tsc --noEmit
npm run lint
npm run build
PARK_SCREENSHOT_DIR=/tmp/community-e2e node scripts/park/verify-community.mjs
```

2026-11-28 기준 전체 테스트는 111개다. 브라우저 검증은 데스크톱·모바일 중앙 정렬, 카드 높이, 이름 없는 장소 제외와 비밀번호 글 작성 → 상세 URL → 수정 → 삭제를 실제 API·SQLite까지 왕복한다. 카카오 실제 OAuth는 자격증명이 있는 개발 앱에서 별도로 확인해야 한다.

## 의도적으로 제외한 기능

- 좋아요·핫 게시글: 초기 트래픽에서는 순위를 만들 신호가 부족해 최신순만 유지한다.
- 내부 1:1 채팅: 차단, 신고, 보관기간과 개인정보 처리 기준 없이 메시지만 추가하지 않는다. 현재는 선택적 오픈채팅 링크를 사용한다.
- 중첩 답글·이미지·멘션·알림: MVP 댓글은 한 단계 텍스트만 지원한다.
- 관리자 고정: 운영자 권한과 관리 화면이 생긴 뒤 공식 공지에만 검토한다.

## 남은 운영 위험

- 글·댓글 도배 및 비밀번호 실패 기록은 프로세스 메모리다. 서버를 여러 대로 늘리면 Redis 같은 공유 저장소가 필요하다.
- 신고자 식별과 중복 신고 방지가 없어 한 사람이 세 번 신고할 수 있다.
- 사람 찾기 글의 제3자 개인정보를 자동으로 완전히 판별하지 못한다.
- 실제 카카오 로그인은 개발·운영 도메인별 Redirect URI와 자격증명 설정이 필요하다.
