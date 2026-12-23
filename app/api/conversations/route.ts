import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { isBlockedEitherWay } from "@/lib/visibility";
import { notify } from "@/lib/notifications";
import { chatSummaries } from "@/lib/mongo-chat";
import { redisDel, redisGet, redisSet } from "@/lib/redis-cache";

const createSchema = z.object({
  type: z.enum(["DIRECT", "GROUP"]),
  memberIds: z.array(z.string()).min(1).max(40),
  title: z.string().max(80).optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const cacheKey = `conversations:v1:${user.id}`;
    const cached = await redisGet<{ items: unknown[] }>(cacheKey);
    if (cached) return json(cached);
    const memberships = await prisma.conversationMember.findMany({
      where: { userId: user.id, status: "ACCEPTED" },
      include: {
        conversation: {
          include: {
            members: {
              where: { status: "ACCEPTED" },
              include: {
                user: { select: { id: true, name: true, username: true, image: true, encryptionPublicKey: true } },
              },
            },
          },
        },
      },
      orderBy: { conversation: { updatedAt: "desc" } },
    });
    const summaries = await chatSummaries(memberships.map((row) => ({ conversationId: row.conversationId, lastReadAt: row.lastReadAt })), user.id);
    const items = memberships.map((row) => {
        const summary = summaries.get(row.conversationId);
        const lastMessage = summary?.lastMessage;
        return {
          id: row.conversation.id,
          type: row.conversation.type,
          title: row.conversation.title,
          members: row.conversation.members.map((member) => member.user),
          lastMessage: lastMessage ? { id: lastMessage._id, createdAt: lastMessage.createdAt, body: "🔒 Encrypted message" } : null,
          unread: summary?.unread ?? 0,
          updatedAt: row.conversation.updatedAt,
        };
      });
    const result = { items };
    void redisSet(cacheKey, result, 3);
    return json(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const body = createSchema.parse(await req.json());
    const uniqueIds = [...new Set([user.id, ...body.memberIds])];
    if (uniqueIds.length < 2) {
      throw new HttpError(400, "Need at least one other member");
    }
    if (body.type === "DIRECT" && uniqueIds.length !== 2) {
      throw new HttpError(400, "Direct chats require exactly one other member");
    }
    for (const id of uniqueIds) {
      if (id !== user.id) {
        if (await isBlockedEitherWay(user.id, id)) {
          throw new HttpError(403, "Cannot message a blocked account");
        }
        const target = await prisma.user.findUnique({
          where: { id },
          select: { allowMessagesFrom: true },
        });
        if (target?.allowMessagesFrom === "NOBODY") {
          throw new HttpError(403, "This user has disabled direct messages");
        }
        if (target?.allowMessagesFrom === "FOLLOWERS") {
          const isFollower = await prisma.follow.findUnique({
            where: { followerId_followingId: { followerId: user.id, followingId: id } },
          });
          if (!isFollower) {
            throw new HttpError(403, "This user only accepts messages from followers");
          }
        }
      }
    }
    if (body.type === "DIRECT") {
      const otherId = uniqueIds.find((id) => id !== user.id)!;
      const existing = await prisma.conversation.findFirst({
        where: {
          type: "DIRECT",
          AND: [
            { members: { some: { userId: user.id } } },
            { members: { some: { userId: otherId } } },
          ],
        },
      });
      if (existing) return json({ id: existing.id, existing: true });
    }
    const conversation = await prisma.conversation.create({
      data: {
        type: body.type,
        title: body.type === "GROUP" ? body.title || "Group chat" : null,
        members: {
          create: uniqueIds.map((id) => ({
            userId: id,
            role: id === user.id ? "ADMIN" : "MEMBER",
          })),
        },
      },
    });
    if (body.type === "GROUP") {
      await prisma.$executeRaw`
        UPDATE "ConversationMember" SET "status" = 'PENDING'
        WHERE "conversationId" = ${conversation.id} AND "userId" <> ${user.id}
      `;
    }
    if (body.type === "GROUP") {
      await Promise.all(uniqueIds.filter((id) => id !== user.id).map((id) => notify({
        userId: id,
        actorId: user.id,
        type: "MESSAGE",
        entityId: conversation.id,
        payload: { kind: "GROUP_INVITE" },
      })));
    }
    await Promise.all(uniqueIds.map((id) => redisDel(`conversations:v1:${id}`)));
    return json({ id: conversation.id, existing: false }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
