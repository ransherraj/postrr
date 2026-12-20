import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { notify } from "@/lib/notifications";
import { isBlockedEitherWay } from "@/lib/visibility";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const post = await prisma.post.findFirst({
      where: { id, status: "PUBLISHED", deletedAt: null },
    });
    if (!post) throw new HttpError(404, "Not found");
    if (await isBlockedEitherWay(user.id, post.authorId)) {
      throw new HttpError(403, "Forbidden");
    }
    const existing = await prisma.like.findUnique({
      where: { userId_postId: { userId: user.id, postId: id } },
    });
    if (existing) {
      await prisma.like.delete({
        where: { userId_postId: { userId: user.id, postId: id } },
      });
      return json({ liked: false });
    }
    await prisma.like.create({ data: { userId: user.id, postId: id } });
    await notify({ userId: post.authorId, actorId: user.id, type: "LIKE", entityId: id });
    return json({ liked: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
