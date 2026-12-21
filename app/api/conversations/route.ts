import { z } from "zod";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { isBlockedEitherWay } from "@/lib/visibility";
import { notify } from "@/lib/notifications";

const createSchema = z.object({
  type: z.enum(["DIRECT", "GROUP"]),
  memberIds: z.array(z.string()).min(1).max(40),
  title: z.string().max(80).optional(),
});

export async function GET() {
  try {
    const user = await requireUser();
    const accepted = await prisma.$queryRaw<Array<{ conversationId: string }>>`
      SELECT "conversationId" FROM "ConversationMember" WHERE "userId" = ${user.id} AND "status" = 'ACCEPTED'
    `;
    const conversationIds = accepted.map((row) => row.conversationId);
    const acceptedMembers = conversationIds.length
      ? await prisma.$queryRaw<Array<{ conversationId: string; userId: string }>>`
          SELECT "conversationId", "userId" FROM "ConversationMember"
          WHERE "status" = 'ACCEPTED' AND "conversationId" IN (${Prisma.join(conversationIds)})
        `
      : [];
    const activeMemberIds = new Map<string, Set<string>>();
    for (const row of acceptedMembers) {
      const ids = activeMemberIds.get(row.conversationId) ?? new Set<string>();
      ids.add(row.userId);
      activeMemberIds.set(row.conversationId, ids);
    }
    const memberships = await prisma.conversationMember.findMany({
      where: { userId: user.id, conversationId: { in: conversationIds } },
      include: {
        conversation: {
          include: {
            members: {
              include: {
                user: { select: { id: true, name: true, username: true, image: true, encryptionPublicKey: true } },
              },
            },
            messages: { where: { deletedAt: null }, orderBy: { createdAt: "desc" }, take: 1, select: { id: true, createdAt: true } },
          },
        },
      },
      orderBy: { conversation: { updatedAt: "desc" } },
    });
    const items = await Promise.all(
      memberships.map(async (row) => {
        const unread = await prisma.message.count({
          where: {
            conversationId: row.conversationId,
            createdAt: { gt: row.lastReadAt },
            senderId: { not: user.id },
            deletedAt: null,
          },
        });
        return {
          id: row.conversation.id,
          type: row.conversation.type,
          title: row.conversation.title,
          members: row.conversation.members.filter((member) => activeMemberIds.get(row.conversationId)?.has(member.userId)).map((member) => member.user),
          lastMessage: row.conversation.messages[0] ? { ...row.conversation.messages[0], body: "🔒 Encrypted message" } : null,
          unread,
          updatedAt: row.conversation.updatedAt,
        };
      }),
    );
    return json({ items });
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
    return json({ id: conversation.id, existing: false }, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
