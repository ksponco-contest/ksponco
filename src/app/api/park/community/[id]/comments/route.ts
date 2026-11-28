import { comments } from "@/server/community/comments";
import { communityRuntime } from "@/server/community/runtime";

type Context = { params: Promise<{ id: string }> };
async function handle(request: Request, { params }: Context) {
  const { id } = await params;
  const runtime = communityRuntime();
  return comments(
    request,
    {
      db: runtime.db,
      limit: runtime.commentLimit,
      globalLimit: runtime.globalCommentLimit,
      passwordLimit: runtime.commentPasswordLimit,
    },
    { postId: id },
  );
}

export { handle as GET, handle as POST };
