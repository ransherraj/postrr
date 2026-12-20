import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json } from "@/lib/errors";
import { blockedIdsFor } from "@/lib/visibility";
import { postInclude, serializePost } from "@/lib/posts";

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const author = url.searchParams.get("author")?.replace(/^@/, "").trim() ?? "";
    const kindParam = url.searchParams.get("kind")?.toUpperCase() ?? "";
    const validKinds = new Set(["POST", "PHOTO", "REEL", "JOB", "FILE"]);

    if (q.length < 1 && !author && !validKinds.has(kindParam)) {
      return json({ users: [], posts: [] });
    }
    const blocked = [...(await blockedIdsFor(user.id))];
    const users =
      q.length >= 1 && !author
        ? await prisma.user.findMany({
            where: {
              deletedAt: null,
              id: blocked.length ? { notIn: blocked } : undefined,
              OR: [
                { username: { contains: q, mode: "insensitive" } },
                { name: { contains: q, mode: "insensitive" } },
              ],
            },
            take: 12,
            select: { id: true, name: true, username: true, image: true, bio: true },
          })
        : [];
    const postRows = await prisma.post.findMany({
      where: {
        status: "PUBLISHED",
        deletedAt: null,
        authorId: blocked.length ? { notIn: blocked } : undefined,
        ...(author ? { author: { username: { equals: author, mode: "insensitive" } } } : {}),
        ...(validKinds.has(kindParam)
          ? { kind: kindParam as "POST" | "PHOTO" | "REEL" | "JOB" | "FILE" }
          : { kind: { not: "STORY" } }),
        ...(q
          ? {
              OR: [
                { caption: { contains: q, mode: "insensitive" } },
                { fileName: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      take: 30,
      orderBy: { createdAt: "desc" },
      include: postInclude(user.id),
    });
    const lowered = q.toLowerCase().replace(/^#/, "");
    const posts = postRows.map((p) => serializePost(p, user.id));
    if (lowered && posts.length < 10) {
      const tagMatches = await prisma.post.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          kind: { not: "STORY" },
          authorId: blocked.length ? { notIn: blocked } : undefined,
          id: { notIn: posts.map((p) => p.id) },
        },
        take: 60,
        orderBy: { createdAt: "desc" },
        include: postInclude(user.id),
      });
      for (const row of tagMatches) {
        const d = row.details as { tags?: string[]; company?: string; location?: string } | null;
        const hay = [
          ...(d?.tags ?? []),
          d?.company ?? "",
          d?.location ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (hay.includes(lowered)) {
          posts.push(serializePost(row, user.id));
        }
      }
    }
    return json({ users, posts });
  } catch (error) {
    return handleRouteError(error);
  }
}
