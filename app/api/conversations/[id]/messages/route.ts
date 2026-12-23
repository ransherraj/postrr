import { z } from "zod";
import { after } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { decodeCursor, encodeCursor } from "@/lib/pagination";
import { notify } from "@/lib/notifications";
import { rateLimit } from "@/lib/rate-limit";
import { isBlockedEitherWay } from "@/lib/visibility";
import { addChatMessage, getChatMessages } from "@/lib/mongo-chat";
import { redisDel } from "@/lib/redis-cache";

const schema = z.object({
  body: z.string().min(1).max(3_000_000),
});

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const members = await prisma.$queryRaw<Array<{ userId: string; lastReadAt: Date; id: string; name: string | null; username: string | null; image: string | null }>>`
      SELECT cm."userId", cm."lastReadAt", u."id", u."name", u."username", u."image"
      FROM "ConversationMember" AS cm JOIN "User" AS u ON u."id" = cm."userId"
      WHERE cm."conversationId" = ${id} AND cm."status" = 'ACCEPTED'
    `;
    if (!members.some((member) => member.userId === user.id)) throw new HttpError(403, "Accept this group invitation before opening the conversation");
    const url = new URL(req.url);
    const cursor = decodeCursor(url.searchParams.get("cursor"));
    const take = 40;
    const storedRows = await getChatMessages(id, cursor ? { createdAt: new Date(cursor.createdAt), id: cursor.id } : undefined, take);
    const senderById = new Map(members.map((member) => [member.id, { id: member.id, name: member.name, username: member.username, image: member.image }]));
    const rows = storedRows.map((row) => ({ ...row, id: row._id, sender: senderById.get(row.senderId) ?? null }));
    const last = rows[rows.length - 1];
    return json({
      items: rows.map((row) => ({
        ...row,
        readBy: members.filter((state) => state.userId !== user.id && state.lastReadAt >= row.createdAt).map((state) => state.userId),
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
    const convo = await prisma.conversation.findUnique({
      where: { id },
      include: { members: { where: { status: "ACCEPTED" }, include: { user: { select: { id: true, name: true, username: true, image: true } } } } },
    });
    if (!convo) throw new HttpError(404, "Not found");
    const acceptedMembers = convo.members.map((member) => ({ userId: member.userId }));
    if (!acceptedMembers.some((member) => member.userId === user.id)) throw new HttpError(403, "Accept this group invitation before opening the conversation");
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
    const sender = convo.members.find((member) => member.userId === user.id)?.user ?? null;
    const message = { ...stored, id: stored._id, sender };
    after(async () => {
      await prisma.conversation.update({ where: { id }, data: { updatedAt: new Date() } });
      await Promise.all(acceptedMembers.map(async (member) => {
        await redisDel(`conversations:v1:${member.userId}`);
        if (member.userId !== user.id) await notify({ userId: member.userId, actorId: user.id, type: "MESSAGE", entityId: id });
      }
      ));
    });
    return json(message, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
