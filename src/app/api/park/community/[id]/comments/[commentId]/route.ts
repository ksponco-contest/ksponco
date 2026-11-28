import { comments } from "@/server/community/comments";
import { communityRuntime } from "@/server/community/runtime";

type Context = { params: Promise<{ id: string; commentId: string }> };
async function handle(request: Request, { params }: Context) {
  const { id, commentId } = await params;
  const runtime = communityRuntime();
  return comments(
    request,
    {
      db: runtime.db,
      limit: runtime.commentLimit,
      globalLimit: runtime.globalCommentLimit,
      passwordLimit: runtime.commentPasswordLimit,
    },
    { postId: id, commentId },
  );
}

export { handle as DELETE, handle as PATCH };
