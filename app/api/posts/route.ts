import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { rateLimit } from "@/lib/rate-limit";
import { cursorWhere, decodeCursor, pageResult } from "@/lib/pagination";
import { postInclude, serializePost } from "@/lib/posts";
import { blockedIdsFor, mutedIdsFor } from "@/lib/visibility";
import { mediaKind } from "@/lib/media";
import { publicUrlForKey } from "@/lib/storage";
import { redisGet, redisSet } from "@/lib/redis-cache";

const detailsSchema = z
  .object({
    location: z.string().max(120).optional(),
    tags: z.array(z.string().max(32)).max(12).optional(),
    link: z
      .string()
      .max(240)
      .refine((v) => v === "" || v.startsWith("https://") || v.startsWith("http://"), "Invalid URL")
      .optional(),
    mood: z.string().max(40).optional(),
    category: z.string().max(40).optional(),
    contentWarning: z.string().max(120).optional(),
    allowComments: z.boolean().optional(),
    company: z.string().max(100).optional(),
    jobLocation: z.string().max(100).optional(),
    jobType: z.string().max(40).optional(),
    salary: z.string().max(60).optional(),
    applyUrl: z
      .string()
      .max(240)
      .refine((v) => v === "" || v.startsWith("https://") || v.startsWith("http://"), "Invalid URL")
      .optional(),
  })
  .optional();

const createSchema = z.object({
  kind: z.enum(["POST", "PHOTO", "REEL", "STORY", "JOB", "FILE"]).optional().default("POST"),
  caption: z.string().min(1).max(4000),
  details: detailsSchema,
  uploadId: z.string().optional(),
});

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const url = new URL(req.url);
    const tab = url.searchParams.get("tab") || "home";
    const cursor = decodeCursor(url.searchParams.get("cursor"));
    const cacheKey = `feed:v1:${user.id}:${url.searchParams.toString()}`;
    const cached = await redisGet<unknown>(cacheKey);
    if (cached) return json(cached);
    const respond = (payload: unknown) => { void redisSet(cacheKey, payload, 5); return json(payload); };
    const take = 12;
    const blocked = await blockedIdsFor(user.id);
    const muted = await mutedIdsFor(user.id);
    const hiddenSet = new Set([...blocked, ...muted]);
    const now = new Date();

    if (tab === "stories") {
      const stories = await prisma.post.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          kind: "STORY",
          expiresAt: { gt: now },
          ...(blocked.size ? { authorId: { notIn: [...blocked] } } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 40,
        include: postInclude(user.id),
      });
      return respond({
        items: stories.map((post) => serializePost(post, user.id)),
      });
    }

    if (tab === "trending") {
      const recent = await prisma.post.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          OR: [{ kind: { not: "STORY" } }, { expiresAt: { gt: now } }],
          ...(hiddenSet.size ? { authorId: { notIn: [...hiddenSet] } } : {}),
        },
        orderBy: [{ createdAt: "desc" }],
        take: 80,
        include: postInclude(user.id),
      });
      const serialized = recent.map((post) => serializePost(post, user.id));
      const famous = [...serialized]
        .filter((p) => p.kind !== "STORY")
        .sort((a, b) => b.score - a.score)
        .slice(0, 6);
      const reels = [...serialized]
        .filter((p) => p.kind === "REEL" || p.mediaType === "VIDEO")
        .sort((a, b) => b.score - a.score)
        .slice(0, 6);
      const tagCounts = new Map<string, number>();
      for (const p of serialized) {
        const d = p.details as { tags?: string[] } | null;
        for (const t of d?.tags ?? []) {
          const clean = t.replace(/^#/, "").trim().toLowerCase();
          if (clean) tagCounts.set(clean, (tagCounts.get(clean) ?? 0) + 1);
        }
      }
      const tags = [...tagCounts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([tag, count]) => ({ tag, count }));
      return respond({ famous, reels, tags });
    }

    const following = await prisma.follow.findMany({
      where: { followerId: user.id },
      select: { followingId: true },
    });
    const followingIds = following
      .map((row) => row.followingId)
      .filter((id) => !hiddenSet.has(id));

    const authorFilter =
      tab === "following"
        ? { authorId: { in: followingIds.length ? followingIds : ["__none__"] } }
        : hiddenSet.size
          ? { authorId: { notIn: [...hiddenSet] } }
          : {};

    const kindFilter =
      tab === "reels"
        ? { OR: [{ kind: "REEL" as const }, { mediaType: "VIDEO" as const }] }
        : tab === "jobs"
          ? { kind: "JOB" as const }
          : tab === "files"
            ? { OR: [{ kind: "FILE" as const }, { mediaType: "DOCUMENT" as const }] }
            : { kind: { not: "STORY" as const } };

    if (tab === "popular") {
      const rows = await prisma.post.findMany({
        where: {
          status: "PUBLISHED",
          deletedAt: null,
          kind: { not: "STORY" },
          ...(hiddenSet.size ? { authorId: { notIn: [...hiddenSet] } } : {}),
        },
        orderBy: [{ createdAt: "desc" }],
        take: 100,
        include: postInclude(user.id),
      });
      const ranked = rows
        .map((post) => serializePost(post, user.id))
        .sort((a, b) => b.score - a.score)
        .slice(0, 30);
      return respond({ items: ranked, nextCursor: null });
    }

    const rows = await prisma.post.findMany({
      where: {
        status: "PUBLISHED",
        deletedAt: null,
        ...authorFilter,
        AND: [kindFilter, cursorWhere(cursor)],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      include: postInclude(user.id),
    });
    const page = pageResult(rows, take);
    return respond({
      items: page.items.map((post) => serializePost(post, user.id)),
      nextCursor: page.nextCursor,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(`post:${user.id}`, 40, 60 * 60 * 1000);
    const body = createSchema.parse(await req.json());
    let media: {
      mediaKey: string | null;
      mediaUrl: string | null;
      mediaType: "NONE" | "IMAGE" | "VIDEO" | "DOCUMENT";
      mimeType: string | null;
      mediaSize: number | null;
      fileName: string | null;
    } = {
      mediaKey: null,
      mediaUrl: null,
      mediaType: "NONE",
      mimeType: null,
      mediaSize: null,
      fileName: null,
    };

    if (body.uploadId) {
      const upload = await prisma.upload.findUnique({ where: { id: body.uploadId } });
      if (!upload || upload.userId !== user.id || upload.status !== "VERIFIED") {
        throw new HttpError(400, "Media is not verified");
      }
      media = {
        mediaKey: upload.key,
        mediaUrl: publicUrlForKey(upload.key),
        mediaType: mediaKind(upload.mimeType),
        mimeType: upload.mimeType,
        mediaSize: upload.size,
        fileName: upload.fileName,
      };
    }

    const expiresAt =
      body.kind === "STORY" ? new Date(Date.now() + 24 * 60 * 60 * 1000) : null;

    const post = await prisma.post.create({
      data: {
        authorId: user.id,
        kind: body.kind,
        caption: body.caption,
        details: body.details,
        expiresAt,
        ...media,
      },
      include: postInclude(user.id),
    });
    return json(serializePost(post, user.id), 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
