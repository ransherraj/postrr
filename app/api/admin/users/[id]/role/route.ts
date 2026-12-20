import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/origin";
import { canAssignRole, parseRole } from "@/lib/rbac";
import { writeAudit } from "@/lib/audit";

const schema = z.object({ role: z.string() });

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const actor = await requireRole("ADMIN");
    if (!canAssignRole(actor)) throw new HttpError(403, "Forbidden");
    const { id } = await ctx.params;
    const body = schema.parse(await req.json());
    const role = parseRole(body.role);
    if (!role) throw new HttpError(400, "Invalid role");
    const updated = await prisma.user.update({
      where: { id },
      data: { role },
    });
    await writeAudit({
      actorId: actor.id,
      action: "ASSIGN_ROLE",
      entityType: "User",
      entityId: id,
      metadata: { role },
      ip: clientIp(req),
    });
    return json({ id: updated.id, role: updated.role });
  } catch (error) {
    return handleRouteError(error);
  }
}
