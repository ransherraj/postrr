import { prisma } from "@/lib/prisma";

export async function blockedIdsFor(userId: string) {
  const [blocked, blockedBy] = await Promise.all([
    prisma.block.findMany({ where: { blockerId: userId }, select: { blockedId: true } }),
    prisma.block.findMany({ where: { blockedId: userId }, select: { blockerId: true } }),
  ]);
  return new Set([
    ...blocked.map((row) => row.blockedId),
    ...blockedBy.map((row) => row.blockerId),
  ]);
}

export async function mutedIdsFor(userId: string) {
  const muted = await prisma.mute.findMany({
    where: { muterId: userId },
    select: { mutedId: true },
  });
  return new Set(muted.map((row) => row.mutedId));
}

export async function restrictedIdsFor(userId: string) {
  const rows = await prisma.restrict.findMany({
    where: { restricterId: userId },
    select: { restrictedId: true },
  });
  return new Set(rows.map((row) => row.restrictedId));
}

export async function isRestrictedBy(restricterId: string, restrictedId: string) {
  const hit = await prisma.restrict.findUnique({
    where: { restricterId_restrictedId: { restricterId, restrictedId } },
  });
  return Boolean(hit);
}

export async function isBlockedEitherWay(a: string, b: string) {
  const hit = await prisma.block.findFirst({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
  });
  return Boolean(hit);
}
