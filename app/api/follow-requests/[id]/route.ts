import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertSameOrigin } from "@/lib/origin";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { notify } from "@/lib/notifications";

const schema = z.object({ action: z.enum(["accept", "decline"]) });
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const { action } = schema.parse(await req.json());
    const request = await prisma.followRequest.findUnique({ where: { id } });
    if (!request || request.recipientId !== user.id) throw new HttpError(404, "Follow request not found");
    if (request.status !== "PENDING") throw new HttpError(409, "This request has already been handled");
    if (action === "accept") {
      await prisma.$transaction(async (tx) => {
        await tx.follow.upsert({
          where: { followerId_followingId: { followerId: request.requesterId, followingId: user.id } },
          create: { followerId: request.requesterId, followingId: user.id },
          update: {},
        });
        await tx.followRequest.update({ where: { id }, data: { status: "ACCEPTED" } });
        await tx.notification.updateMany({ where: { type: "FOLLOW_REQUEST", entityId: id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
      });
      await notify({ userId: request.requesterId, actorId: user.id, type: "FOLLOW", entityId: user.id });
    } else {
      await prisma.$transaction([
        prisma.followRequest.update({ where: { id }, data: { status: "DECLINED" } }),
        prisma.notification.updateMany({ where: { type: "FOLLOW_REQUEST", entityId: id, userId: user.id, readAt: null }, data: { readAt: new Date() } }),
      ]);
    }
    return json({ ok: true, status: action === "accept" ? "ACCEPTED" : "DECLINED" });
  } catch (error) { return handleRouteError(error); }
}
