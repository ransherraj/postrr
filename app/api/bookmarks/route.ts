import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json } from "@/lib/errors";
import { postInclude, serializePost } from "@/lib/posts";

export async function GET() {
  try {
    const user = await requireUser();
    const rows = await prisma.bookmark.findMany({
      where: { userId: user.id, post: { status: "PUBLISHED", deletedAt: null } },
      orderBy: { createdAt: "desc" },
      include: { post: { include: postInclude(user.id) } },
    });
    return json({ items: rows.map((row) => serializePost(row.post, user.id)) });
  } catch (error) {
    return handleRouteError(error);
  }
}
