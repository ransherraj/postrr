import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const post = await prisma.post.findFirst({
      where: { id, status: "PUBLISHED", deletedAt: null },
    });
    if (!post) throw new HttpError(404, "Not found");
    const existing = await prisma.bookmark.findUnique({
      where: { userId_postId: { userId: user.id, postId: id } },
    });
    if (existing) {
      await prisma.bookmark.delete({
        where: { userId_postId: { userId: user.id, postId: id } },
      });
      return json({ bookmarked: false });
    }
    await prisma.bookmark.create({ data: { userId: user.id, postId: id } });
    return json({ bookmarked: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
