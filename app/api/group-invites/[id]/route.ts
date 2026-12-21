import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertSameOrigin } from "@/lib/origin";
import { handleRouteError, json, HttpError } from "@/lib/errors";

const schema = z.object({ action: z.enum(["accept", "decline"]) });
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const { action } = schema.parse(await req.json());
    const invitations = await prisma.$queryRaw<Array<{ status: string; type: string }>>`
      SELECT cm."status"::text AS status, c."type"::text AS type FROM "ConversationMember" cm
      JOIN "Conversation" c ON c.id = cm."conversationId"
      WHERE cm."conversationId" = ${id} AND cm."userId" = ${user.id}
    `;
    if (!invitations[0] || invitations[0].status !== "PENDING" || invitations[0].type !== "GROUP") throw new HttpError(404, "Group invitation not found");
    if (action === "accept") {
      await prisma.$transaction([
        prisma.$executeRaw`UPDATE "ConversationMember" SET "status" = 'ACCEPTED', "lastReadAt" = NOW() WHERE "conversationId" = ${id} AND "userId" = ${user.id} AND "status" = 'PENDING'`,
        prisma.notification.updateMany({ where: { userId: user.id, type: "MESSAGE", entityId: id, readAt: null }, data: { readAt: new Date() } }),
      ]);
      return json({ ok: true, status: "ACCEPTED" });
    }
    await prisma.$transaction([
      prisma.conversationMember.delete({ where: { conversationId_userId: { conversationId: id, userId: user.id } } }),
      prisma.notification.updateMany({ where: { userId: user.id, type: "MESSAGE", entityId: id, readAt: null }, data: { readAt: new Date() } }),
    ]);
    return json({ ok: true, status: "DECLINED" });
  } catch (error) { return handleRouteError(error); }
}
