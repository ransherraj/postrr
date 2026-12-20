import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/origin";
import { writeAudit } from "@/lib/audit";

export async function POST(req: Request, ctx: { params: Promise<{ username: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { username } = await ctx.params;
    const target = await prisma.user.findUnique({ where: { username } });
    if (!target) throw new HttpError(404, "Not found");
    if (target.id === user.id) throw new HttpError(400, "Invalid block");
    const existing = await prisma.block.findUnique({
      where: { blockerId_blockedId: { blockerId: user.id, blockedId: target.id } },
    });
    if (existing) {
      await prisma.block.delete({
        where: { blockerId_blockedId: { blockerId: user.id, blockedId: target.id } },
      });
      return json({ blocked: false });
    }
    await prisma.follow.deleteMany({
      where: {
        OR: [
          { followerId: user.id, followingId: target.id },
          { followerId: target.id, followingId: user.id },
        ],
      },
    });
    await prisma.block.create({
      data: { blockerId: user.id, blockedId: target.id },
    });
    await writeAudit({
      actorId: user.id,
      action: "BLOCK_USER",
      entityType: "User",
      entityId: target.id,
      ip: clientIp(req),
    });
    return json({ blocked: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
