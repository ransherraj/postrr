import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertSameOrigin } from "@/lib/origin";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";

const schema = z.object({ typing: z.boolean() });
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const body = schema.parse(await req.json());
    await rateLimit(`typing:${user.id}`, 30, 10_000);
    const rows = await prisma.$queryRaw<Array<{ allowed: boolean }>>`
      SELECT EXISTS(SELECT 1 FROM "ConversationMember" WHERE "conversationId" = ${id} AND "userId" = ${user.id} AND "status" = 'ACCEPTED') AS "allowed"
    `;
    if (!rows[0]?.allowed) throw new HttpError(403, "Not a member of this conversation");
    if (body.typing) {
      await prisma.$executeRaw`
        INSERT INTO "TypingState" ("conversationId", "userId", "expiresAt")
        VALUES (${id}, ${user.id}, NOW() + INTERVAL '6 seconds')
        ON CONFLICT ("conversationId", "userId") DO UPDATE SET "expiresAt" = EXCLUDED."expiresAt"
      `;
    } else {
      await prisma.$executeRaw`DELETE FROM "TypingState" WHERE "conversationId" = ${id} AND "userId" = ${user.id}`;
    }
    return json({ ok: true });
  } catch (error) { return handleRouteError(error); }
}
