import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json } from "@/lib/errors";

export async function GET() {
  try {
    const user = await requireUser();
    const items = await prisma.followRequest.findMany({
      where: { recipientId: user.id, status: "PENDING" },
      orderBy: { createdAt: "desc" },
      include: { requester: { select: { id: true, name: true, username: true, image: true, bio: true } } },
    });
    return json({ items });
  } catch (error) { return handleRouteError(error); }
}
