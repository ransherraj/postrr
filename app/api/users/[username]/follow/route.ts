import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { notify } from "@/lib/notifications";
import { isBlockedEitherWay } from "@/lib/visibility";

export async function POST(req: Request, ctx: { params: Promise<{ username: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { username } = await ctx.params;
    const target = await prisma.user.findUnique({ where: { username } });
    if (!target || target.deletedAt) throw new HttpError(404, "Not found");
    if (target.id === user.id) throw new HttpError(400, "You cannot follow yourself");
    if (await isBlockedEitherWay(user.id, target.id)) throw new HttpError(403, "Forbidden");
    const existing = await prisma.follow.findUnique({
      where: { followerId_followingId: { followerId: user.id, followingId: target.id } },
    });
    if (existing) {
      await prisma.follow.delete({
        where: { followerId_followingId: { followerId: user.id, followingId: target.id } },
      });
      return json({ following: false });
    }
    await prisma.follow.create({
      data: { followerId: user.id, followingId: target.id },
    });
    await notify({ userId: target.id, actorId: user.id, type: "FOLLOW", entityId: user.id });
    return json({ following: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
