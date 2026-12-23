import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { postInclude, serializePost } from "@/lib/posts";
import { blockedIdsFor } from "@/lib/visibility";

export async function GET(req: Request, ctx: { params: Promise<{ username: string }> }) {
  try {
    const viewer = await requireUser();
    const { username } = await ctx.params;
    const url = new URL(req.url);
    const q = url.searchParams.get("q")?.trim() ?? "";
    const kindParam = url.searchParams.get("kind")?.toUpperCase();
    const validKinds = new Set(["POST", "PHOTO", "REEL", "STORY", "JOB", "FILE"]);

    const user = await prisma.user.findUnique({
      where: { username },
      include: {
        _count: {
          select: {
            followers: true,
            following: true,
            posts: { where: { status: "PUBLISHED", deletedAt: null, kind: { not: "STORY" } } },
          },
        },
      },
    });
    if (!user || user.deletedAt) throw new HttpError(404, "Not found");
    const blocked = await blockedIdsFor(viewer.id);
    if (blocked.has(user.id) && viewer.id !== user.id) {
      const iBlocked = await prisma.block.findUnique({
        where: { blockerId_blockedId: { blockerId: viewer.id, blockedId: user.id } },
      });
      if (!iBlocked) throw new HttpError(404, "Not found");
      return json({
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
          bio: user.bio,
          location: user.location,
          website: user.website,
          designation: user.designation,
          socialLinks: user.socialLinks,
          image: user.image,
          isPrivate: user.isPrivate,
          createdAt: user.createdAt,
          counts: user._count,
        },
        viewer: {
          following: false,
          muted: false,
          restricted: false,
          blocked: true,
          isSelf: false,
        },
        posts: [],
      });
    }
    const [following, muted, restricted, followRequest] = await Promise.all([
      prisma.follow.findUnique({
        where: { followerId_followingId: { followerId: viewer.id, followingId: user.id } },
      }),
      prisma.mute.findUnique({
        where: { muterId_mutedId: { muterId: viewer.id, mutedId: user.id } },
      }),
      prisma.restrict.findUnique({
        where: { restricterId_restrictedId: { restricterId: viewer.id, restrictedId: user.id } },
      }),
      prisma.followRequest.findUnique({
        where: { requesterId_recipientId: { requesterId: viewer.id, recipientId: user.id } },
        select: { status: true },
      }),
    ]);

    const privateLocked =
      user.isPrivate && viewer.id !== user.id && !following;

    const posts = privateLocked
      ? []
      : await prisma.post.findMany({
          where: {
            authorId: user.id,
            status: "PUBLISHED",
            deletedAt: null,
            ...(kindParam && validKinds.has(kindParam)
              ? { kind: kindParam as "POST" | "PHOTO" | "REEL" | "STORY" | "JOB" | "FILE" }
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
          orderBy: { createdAt: "desc" },
          take: 40,
          include: postInclude(viewer.id),
        });
    return json({
      user: {
        id: user.id,
        name: user.name,
        username: user.username,
        bio: user.bio,
        location: user.location,
        website: user.website,
        designation: user.designation,
        socialLinks: user.socialLinks,
        ...(viewer.id === user.id ? { email: user.email, role: user.role } : {}),
        image: user.image,
        isPrivate: user.isPrivate,
        createdAt: user.createdAt,
        counts: user._count,
      },
      viewer: {
        following: Boolean(following),
        followRequested: followRequest?.status === "PENDING",
        muted: Boolean(muted),
        restricted: Boolean(restricted),
        blocked: false,
        isSelf: viewer.id === user.id,
        privateLocked,
      },
      posts: posts.map((post) => serializePost(post, viewer.id)),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
