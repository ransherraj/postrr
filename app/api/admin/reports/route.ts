import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/origin";
import { writeAudit } from "@/lib/audit";

const patchSchema = z.object({
  id: z.string(),
  status: z.enum(["OPEN", "REVIEWING", "RESOLVED", "DISMISSED"]),
  resolution: z.string().max(1000).optional(),
});

export async function GET() {
  try {
    await requireRole("MODERATOR", "ADMIN");
    const items = await prisma.report.findMany({
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        reporter: { select: { id: true, username: true, name: true } },
        assignedTo: { select: { id: true, username: true } },
      },
    });
    return json({ items });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request) {
  try {
    assertSameOrigin(req);
    const actor = await requireRole("MODERATOR", "ADMIN");
    const body = patchSchema.parse(await req.json());
    const report = await prisma.report.findUnique({ where: { id: body.id } });
    if (!report) throw new HttpError(404, "Not found");
    const updated = await prisma.report.update({
      where: { id: body.id },
      data: {
        status: body.status,
        resolution: body.resolution,
        assignedToId: actor.id,
      },
    });
    await writeAudit({
      actorId: actor.id,
      action: "MODERATE_REPORT",
      entityType: "Report",
      entityId: body.id,
      metadata: { status: body.status },
      ip: clientIp(req),
    });
    return json(updated);
  } catch (error) {
    return handleRouteError(error);
  }
}
