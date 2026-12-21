import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { isBlockedEitherWay } from "@/lib/visibility";

export async function GET(req: Request, ctx: { params: Promise<{ username: string }> }) {
  try {
    const viewer = await requireUser();
    const { username } = await ctx.params;
    const type = new URL(req.url).searchParams.get("type");
    if (type !== "followers" && type !== "following") throw new HttpError(400, "Invalid connection type");
    const target = await prisma.user.findUnique({ where: { username }, select: { id: true, isPrivate: true } });
    if (!target) throw new HttpError(404, "Not found");
    if (viewer.id !== target.id && await isBlockedEitherWay(viewer.id, target.id)) throw new HttpError(404, "Not found");
    const following = viewer.id === target.id ? null : await prisma.follow.findUnique({ where: { followerId_followingId: { followerId: viewer.id, followingId: target.id } } });
    if (target.isPrivate && viewer.id !== target.id && !following) throw new HttpError(403, "Follow this private account to view its connections");
    const items = type === "followers"
      ? (await prisma.follow.findMany({ where: { followingId: target.id }, orderBy: { createdAt: "desc" }, take: 200, include: { follower: { select: { id: true, name: true, username: true, image: true, bio: true } } } })).map((row) => row.follower)
      : (await prisma.follow.findMany({ where: { followerId: target.id }, orderBy: { createdAt: "desc" }, take: 200, include: { following: { select: { id: true, name: true, username: true, image: true, bio: true } } } })).map((row) => row.following);
    return json({ items });
  } catch (error) { return handleRouteError(error); }
}
