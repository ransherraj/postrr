import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json } from "@/lib/errors";

export async function GET() {
  try {
    const user = await requireUser();
    const pending = await prisma.$queryRaw<Array<{ conversationId: string }>>`
      SELECT cm."conversationId" FROM "ConversationMember" cm JOIN "Conversation" c ON c.id = cm."conversationId"
      WHERE cm."userId" = ${user.id} AND cm."status" = 'PENDING' AND c.type = 'GROUP' ORDER BY cm."joinedAt" DESC
    `;
    const ids = pending.map((row) => row.conversationId);
    const items = await prisma.conversation.findMany({
      where: { id: { in: ids } },
      include: {
        members: {
          include: {
            user: { select: { id: true, name: true, username: true, image: true } },
          },
        },
      },
    });
    const accepted = ids.length ? await prisma.$queryRaw<Array<{ conversationId: string; userId: string }>>`
      SELECT "conversationId", "userId" FROM "ConversationMember" WHERE "status" = 'ACCEPTED' AND "conversationId" IN (${Prisma.join(ids)})
    ` : [];
    const acceptedIds = new Map<string, Set<string>>();
    for (const row of accepted) { const set = acceptedIds.get(row.conversationId) ?? new Set<string>(); set.add(row.userId); acceptedIds.set(row.conversationId, set); }
    return json({ items: items.map((conversation) => ({
      id: conversation.id,
      title: conversation.title,
      members: conversation.members.filter((member) => acceptedIds.get(conversation.id)?.has(member.userId)).map((member) => member.user),
      createdAt: conversation.createdAt,
    })) });
  } catch (error) { return handleRouteError(error); }
}
