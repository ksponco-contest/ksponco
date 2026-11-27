import { localAuth } from "@/server/community/auth-handle";
import { communityRuntime } from "@/server/community/runtime";

async function handle(request: Request) {
  const runtime = communityRuntime();
  return localAuth(request, { store: runtime.auth, loginLimit: runtime.loginLimit });
}

export { handle as GET, handle as POST, handle as DELETE };
