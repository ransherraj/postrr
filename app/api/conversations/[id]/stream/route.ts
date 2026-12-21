import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, HttpError } from "@/lib/errors";
import { createSseStream, type RealtimeEvent } from "@/lib/realtime";

export const runtime = "nodejs";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const rows = await prisma.$queryRaw<Array<{ allowed: boolean }>>`
      SELECT EXISTS(SELECT 1 FROM "ConversationMember" WHERE "conversationId" = ${id} AND "userId" = ${user.id} AND "status" = 'ACCEPTED') AS "allowed"
    `;
    if (!rows[0]?.allowed) throw new HttpError(403, "Accept this group invitation before opening the conversation");

    const cursor = await prisma.message.findFirst({
      where: { conversationId: id, deletedAt: null },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      select: { createdAt: true, id: true },
    });
    let lastSeen = cursor?.createdAt ?? new Date(0);
    let lastId = cursor?.id ?? "";
    let typingSignature: string | null = null;
    let readSignature: string | null = null;
    const stream = await createSseStream(async () => {
      const rows = await prisma.message.findMany({
        where: {
          conversationId: id,
          deletedAt: null,
          OR: [
            { createdAt: { gt: lastSeen } },
            { createdAt: lastSeen, id: { gt: lastId } },
          ],
        },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: 50,
        include: {
          sender: { select: { id: true, name: true, username: true, image: true } },
        },
      });
      const events: RealtimeEvent[] = rows.map((message) => {
        lastSeen = message.createdAt;
        lastId = message.id;
        return { type: "message", payload: message };
      });
      const typing = await prisma.$queryRaw<Array<{ id: string; name: string | null; username: string | null }>>`
        SELECT u."id", u."name", u."username" FROM "TypingState" t
        JOIN "User" u ON u."id" = t."userId"
        JOIN "ConversationMember" cm ON cm."conversationId" = t."conversationId" AND cm."userId" = t."userId" AND cm."status" = 'ACCEPTED'
        WHERE t."conversationId" = ${id} AND t."userId" <> ${user.id} AND t."expiresAt" > NOW()
        ORDER BY t."expiresAt" DESC
      `;
      const signature = typing.map((person) => person.id).sort().join(",");
      if (signature !== typingSignature) {
        typingSignature = signature;
        events.push({ type: "typing", payload: { users: typing } });
      }
      const readStates = await prisma.$queryRaw<Array<{ userId: string; lastReadAt: Date }>>`
        SELECT "userId", "lastReadAt" FROM "ConversationMember"
        WHERE "conversationId" = ${id} AND "status" = 'ACCEPTED' AND "userId" <> ${user.id}
      `;
      const nextReadSignature = readStates.map((state) => `${state.userId}:${state.lastReadAt.toISOString()}`).sort().join(",");
      if (nextReadSignature !== readSignature) {
        readSignature = nextReadSignature;
        events.push({ type: "read", payload: { readStates } });
      }
      return events.length ? events : null;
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
