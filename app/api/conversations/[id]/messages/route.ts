import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { decodeCursor, encodeCursor } from "@/lib/pagination";
import { notify } from "@/lib/notifications";
import { rateLimit } from "@/lib/rate-limit";
import { isBlockedEitherWay } from "@/lib/visibility";
import { addChatMessage, getChatMessages } from "@/lib/mongo-chat";

const schema = z.object({
  body: z.string().min(1).max(3_000_000),
});

async function requireMember(conversationId: string, userId: string) {
  const rows = await prisma.$queryRaw<Array<{ allowed: boolean }>>`
    SELECT EXISTS(SELECT 1 FROM "ConversationMember" WHERE "conversationId" = ${conversationId} AND "userId" = ${userId} AND "status" = 'ACCEPTED') AS "allowed"
  `;
  if (!rows[0]?.allowed) throw new HttpError(403, "Accept this group invitation before opening the conversation");
}

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    await requireMember(id, user.id);
    const url = new URL(req.url);
    const cursor = decodeCursor(url.searchParams.get("cursor"));
    const take = 40;
    const storedRows = await getChatMessages(id, cursor ? { createdAt: new Date(cursor.createdAt), id: cursor.id } : undefined, take);
    const senderIds = [...new Set(storedRows.map((row) => row.senderId))];
    const senders = await prisma.user.findMany({ where: { id: { in: senderIds } }, select: { id: true, name: true, username: true, image: true } });
    const senderById = new Map(senders.map((sender) => [sender.id, sender]));
    const rows = storedRows.map((row) => ({ ...row, id: row._id, sender: senderById.get(row.senderId) ?? null }));
    const last = rows[rows.length - 1];
    const readStates = await prisma.$queryRaw<Array<{ userId: string; lastReadAt: Date }>>`
      SELECT "userId", "lastReadAt" FROM "ConversationMember" WHERE "conversationId" = ${id} AND "status" = 'ACCEPTED'
    `;
    return json({
      items: rows.map((row) => ({
        ...row,
        readBy: readStates.filter((state) => state.userId !== user.id && state.lastReadAt >= row.createdAt).map((state) => state.userId),
      })),
      nextCursor: last ? encodeCursor(last.createdAt, last.id) : null,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(`msg:${user.id}`, 60, 60_000);
    const { id } = await ctx.params;
    await requireMember(id, user.id);
    const convo = await prisma.conversation.findUnique({
      where: { id },
      include: { members: { select: { userId: true } } },
    });
    if (!convo) throw new HttpError(404, "Not found");
    const acceptedMembers = await prisma.$queryRaw<Array<{ userId: string }>>`
      SELECT "userId" FROM "ConversationMember" WHERE "conversationId" = ${id} AND "status" = 'ACCEPTED'
    `;
    if (convo.type === "DIRECT") {
      const other = convo.members.find((m) => m.userId !== user.id);
      if (other && (await isBlockedEitherWay(user.id, other.userId))) {
        throw new HttpError(403, "Cannot message a blocked account");
      }
    }
    const body = schema.parse(await req.json());
    let parsed: { v?: number; keys?: Record<string, string> };
    try { parsed = JSON.parse(body.body); } catch { throw new HttpError(400, "Messages must be end-to-end encrypted"); }
    if (parsed.v !== 1 || !parsed.keys || acceptedMembers.some((member) => !parsed.keys?.[member.userId]) || !parsed.keys[user.id]) {
      throw new HttpError(400, "Encrypted message is missing a recipient key");
    }
    const stored = await addChatMessage(id, user.id, body.body);
    const sender = await prisma.user.findUnique({ where: { id: user.id }, select: { id: true, name: true, username: true, image: true } });
    const message = { ...stored, id: stored._id, sender };
    await prisma.conversation.update({
      where: { id },
      data: { updatedAt: new Date() },
    });
    await Promise.all(
      acceptedMembers.filter((member) => member.userId !== user.id).map((member) =>
        notify({
          userId: member.userId,
          actorId: user.id,
          type: "MESSAGE",
          entityId: id,
        }),
      ),
    );
    return json(message, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
