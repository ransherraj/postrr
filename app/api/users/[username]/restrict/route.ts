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
    if (!target || target.deletedAt) throw new HttpError(404, "Not found");
    if (target.id === user.id) throw new HttpError(400, "Invalid restrict");
    const existing = await prisma.restrict.findUnique({
      where: { restricterId_restrictedId: { restricterId: user.id, restrictedId: target.id } },
    });
    if (existing) {
      await prisma.restrict.delete({
        where: { restricterId_restrictedId: { restricterId: user.id, restrictedId: target.id } },
      });
      await writeAudit({
        actorId: user.id,
        action: "UNRESTRICT_USER",
        entityType: "User",
        entityId: target.id,
        ip: clientIp(req),
      });
      return json({ restricted: false });
    }
    await prisma.restrict.create({
      data: { restricterId: user.id, restrictedId: target.id },
    });
    await writeAudit({
      actorId: user.id,
      action: "RESTRICT_USER",
      entityType: "User",
      entityId: target.id,
      ip: clientIp(req),
    });
    return json({ restricted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
