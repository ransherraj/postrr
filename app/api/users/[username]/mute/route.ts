import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";

export async function POST(req: Request, ctx: { params: Promise<{ username: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { username } = await ctx.params;
    const target = await prisma.user.findUnique({ where: { username } });
    if (!target) throw new HttpError(404, "Not found");
    if (target.id === user.id) throw new HttpError(400, "Invalid mute");
    const existing = await prisma.mute.findUnique({
      where: { muterId_mutedId: { muterId: user.id, mutedId: target.id } },
    });
    if (existing) {
      await prisma.mute.delete({
        where: { muterId_mutedId: { muterId: user.id, mutedId: target.id } },
      });
      return json({ muted: false });
    }
    await prisma.mute.create({ data: { muterId: user.id, mutedId: target.id } });
    return json({ muted: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
