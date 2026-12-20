import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/session";
import { handleRouteError, json } from "@/lib/errors";

export async function GET() {
  try {
    await requireRole("ADMIN");
    const items = await prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 80,
      include: { actor: { select: { username: true, role: true } } },
    });
    return json({ items });
  } catch (error) {
    return handleRouteError(error);
  }
}
