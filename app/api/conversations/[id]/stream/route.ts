import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, HttpError } from "@/lib/errors";
import { createSseStream } from "@/lib/realtime";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const member = await prisma.conversationMember.findUnique({
      where: { conversationId_userId: { conversationId: id, userId: user.id } },
    });
    if (!member) throw new HttpError(403, "Not a member of this conversation");

    let lastSeen = new Date();
    const stream = await createSseStream(async () => {
      const latest = await prisma.message.findFirst({
        where: {
          conversationId: id,
          createdAt: { gt: lastSeen },
          deletedAt: null,
        },
        orderBy: { createdAt: "desc" },
        include: {
          sender: { select: { id: true, name: true, username: true, image: true } },
        },
      });
      if (!latest) return null;
      lastSeen = latest.createdAt;
      return { type: "message", payload: latest };
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
