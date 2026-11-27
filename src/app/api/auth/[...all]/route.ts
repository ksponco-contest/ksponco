import { getAuth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

async function handle(request: Request) {
  const auth = await getAuth();
  if (!auth)
    return Response.json(
      { message: "카카오 로그인이 아직 설정되지 않았습니다." },
      { status: 503 },
    );
  return toNextJsHandler(auth).GET(request);
}

export { handle as GET, handle as POST };
