import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/origin";
import { canSoftDeletePost } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const comment = await prisma.comment.findUnique({ where: { id } });
    if (!comment || comment.deletedAt) throw new HttpError(404, "Not found");
    if (!canSoftDeletePost(user, comment.authorId)) throw new HttpError(403, "Forbidden");
    await prisma.comment.update({
      where: { id },
      data: { deletedAt: new Date(), body: "[removed]" },
    });
    await writeAudit({
      actorId: user.id,
      action: "SOFT_DELETE_COMMENT",
      entityType: "Comment",
      entityId: id,
      ip: clientIp(req),
    });
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
