import { prisma } from "@/lib/prisma";
import { HttpError } from "@/lib/errors";

export async function rateLimit(key: string, limit: number, windowMs: number) {
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const row = await prisma.rateLimitHit.upsert({
    where: { key_windowStart: { key, windowStart } },
    update: { count: { increment: 1 } },
    create: { key, windowStart, count: 1 },
  });
  if (row.count > limit) {
    throw new HttpError(429, "Too many requests");
  }
}
