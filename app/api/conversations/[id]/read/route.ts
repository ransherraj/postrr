import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const rows = await prisma.$queryRaw<Array<{ allowed: boolean }>>`
      SELECT EXISTS(SELECT 1 FROM "ConversationMember" WHERE "conversationId" = ${id} AND "userId" = ${user.id} AND "status" = 'ACCEPTED') AS "allowed"
    `;
    if (!rows[0]?.allowed) throw new HttpError(403, "Not a member of this conversation");
    await prisma.conversationMember.update({
      where: { conversationId_userId: { conversationId: id, userId: user.id } },
      data: { lastReadAt: new Date() },
    });
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
