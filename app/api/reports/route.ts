import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/origin";
import { rateLimit } from "@/lib/rate-limit";
import { writeAudit } from "@/lib/audit";

const schema = z.object({
  targetType: z.enum(["POST", "COMMENT", "USER", "MESSAGE"]),
  targetId: z.string().min(1),
  reason: z.string().min(3).max(80),
  details: z.string().max(2000).optional(),
});

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(`report:${user.id}`, 10, 60 * 60 * 1000);
    const body = schema.parse(await req.json());
    const report = await prisma.report.create({
      data: {
        reporterId: user.id,
        targetType: body.targetType,
        targetId: body.targetId,
        reason: body.reason,
        details: body.details,
      },
    });
    await writeAudit({
      actorId: user.id,
      action: "CREATE_REPORT",
      entityType: "Report",
      entityId: report.id,
      metadata: { targetType: body.targetType, targetId: body.targetId },
      ip: clientIp(req),
    });
    return json({ ok: true, id: report.id }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
