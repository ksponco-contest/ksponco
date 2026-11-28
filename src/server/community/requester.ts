/**
 * 요청자를 가리키는 키. 제한을 걸 때 쓴다.
 *
 * x-forwarded-for는 누구나 적어 보낼 수 있으므로 기본적으로 믿지 않는다.
 * 프록시 뒤에 두고 그 프록시가 헤더를 덮어쓴다고 운영자가 밝힌 경우
 * (PARK_TRUSTED_PROXY=1)에만 신원으로 쓴다.
 *
 * 여기서 나오는 키는 어느 쪽이든 요청자가 바꿀 수 있다고 보아야 한다.
 * 실제로 막는 힘은 글·댓글 단위 상한과 서버 전체 상한에서 나온다.
 */
export function requesterKey(request: Request, token?: string | null): string {
  if (process.env.PARK_TRUSTED_PROXY === "1") {
    const forwarded = request.headers
      .get("x-forwarded-for")
      ?.split(",")[0]
      ?.trim();
    if (forwarded) return "ip:" + forwarded;
  }
  return token ? "token:" + token : "anonymous";
}
