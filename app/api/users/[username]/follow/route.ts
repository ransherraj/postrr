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
    const target = await prisma.user.findUnique({ where: { username }, select: { id: true, deletedAt: true, isPrivate: true } });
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
    if (target.isPrivate) {
      const existingRequest = await prisma.followRequest.findUnique({
        where: { requesterId_recipientId: { requesterId: user.id, recipientId: target.id } },
      });
      if (existingRequest?.status === "PENDING") {
        await prisma.$transaction([
          prisma.followRequest.delete({ where: { id: existingRequest.id } }),
          prisma.notification.deleteMany({ where: { type: "FOLLOW_REQUEST", entityId: existingRequest.id } }),
        ]);
        return json({ following: false, requested: false, cancelledRequest: true });
      }
      const request = await prisma.followRequest.upsert({
        where: { requesterId_recipientId: { requesterId: user.id, recipientId: target.id } },
        create: { requesterId: user.id, recipientId: target.id, status: "PENDING" },
        update: { status: "PENDING" },
      });
      await prisma.notification.deleteMany({ where: { type: "FOLLOW_REQUEST", entityId: request.id } });
      await notify({ userId: target.id, actorId: user.id, type: "FOLLOW_REQUEST", entityId: request.id });
      return json({ following: false, requested: true });
    }
    await prisma.$transaction(async (tx) => {
      await tx.follow.create({ data: { followerId: user.id, followingId: target.id } });
      const pending = await tx.followRequest.findUnique({
        where: { requesterId_recipientId: { requesterId: user.id, recipientId: target.id } },
      });
      if (pending?.status === "PENDING") {
        await tx.followRequest.update({ where: { id: pending.id }, data: { status: "ACCEPTED" } });
        await tx.notification.deleteMany({ where: { type: "FOLLOW_REQUEST", entityId: pending.id } });
      }
    });
    void notify({ userId: target.id, actorId: user.id, type: "FOLLOW", entityId: user.id }).catch(() => {});
    return json({ following: true, requested: false });
  } catch (error) {
    return handleRouteError(error);
  }
}
