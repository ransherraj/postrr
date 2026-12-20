import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { cursorWhere, decodeCursor, pageResult } from "@/lib/pagination";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const cursor = decodeCursor(new URL(req.url).searchParams.get("cursor"));
    const take = 20;
    const rows = await prisma.notification.findMany({
      where: { userId: user.id, ...cursorWhere(cursor) },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      include: {
        actor: { select: { id: true, name: true, username: true, image: true } },
      },
    });
    const unread = await prisma.notification.count({
      where: { userId: user.id, readAt: null },
    });
    const page = pageResult(rows, take);
    return json({ items: page.items, nextCursor: page.nextCursor, unread });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await prisma.notification.updateMany({
      where: { userId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
