import { prisma } from "@/lib/prisma";
import { isRestrictedBy } from "@/lib/visibility";
import type { NotificationType } from "@prisma/client";

export async function notify(input: {
  userId: string;
  actorId?: string | null;
  type: NotificationType;
  entityId?: string;
  payload?: Record<string, string>;
}) {
  if (input.userId === input.actorId) return;
  if (input.actorId && (await isRestrictedBy(input.userId, input.actorId))) return;

  const recipient = await prisma.user.findUnique({
    where: { id: input.userId },
    select: {
      notifyLikes: true,
      notifyComments: true,
      notifyFollows: true,
      notifyMessages: true,
    },
  });
  if (!recipient) return;
  if (input.type === "LIKE" && !recipient.notifyLikes) return;
  if (input.type === "COMMENT" && !recipient.notifyComments) return;
  if ((input.type === "FOLLOW" || input.type === "FOLLOW_REQUEST") && !recipient.notifyFollows) return;
  if (input.type === "MESSAGE" && !recipient.notifyMessages) return;

  await prisma.notification.create({
    data: {
      userId: input.userId,
      actorId: input.actorId ?? null,
      type: input.type,
      entityId: input.entityId,
      payload: input.payload,
    },
  });
}
