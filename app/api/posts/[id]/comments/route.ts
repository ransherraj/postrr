import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { notify } from "@/lib/notifications";
import { isBlockedEitherWay, restrictedIdsFor } from "@/lib/visibility";
import { isModerator } from "@/lib/rbac";

const schema = z.object({
  body: z.string().min(1).max(2000),
  parentId: z.string().optional(),
});

function nest(
  comments: Array<{
    id: string;
    parentId: string | null;
    body: string;
    createdAt: Date;
    deletedAt: Date | null;
    author: { id: string; name: string | null; username: string | null; image: string | null };
  }>,
) {
  const byParent = new Map<string | null, typeof comments>();
  for (const comment of comments) {
    const key = comment.parentId;
    const list = byParent.get(key) ?? [];
    list.push(comment);
    byParent.set(key, list);
  }
  const walk = (parentId: string | null): unknown[] =>
    (byParent.get(parentId) ?? []).map((comment) => ({
      id: comment.id,
      body: comment.deletedAt ? "[removed]" : comment.body,
      deleted: Boolean(comment.deletedAt),
      createdAt: comment.createdAt,
      author: comment.author,
      replies: walk(comment.id),
    }));
  return walk(null);
}

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const post = await prisma.post.findFirst({ where: { id, deletedAt: null } });
    if (!post) throw new HttpError(404, "Not found");
    if (user.id !== post.authorId && (await isBlockedEitherWay(user.id, post.authorId))) {
      throw new HttpError(404, "Not found");
    }
    const restrictedByAuthor = await restrictedIdsFor(post.authorId);
    const viewerIsOwnerOrMod = user.id === post.authorId || isModerator(user);
    const comments = await prisma.comment.findMany({
      where: { postId: id },
      orderBy: { createdAt: "asc" },
      include: {
        author: { select: { id: true, name: true, username: true, image: true } },
      },
    });
    const visible = comments.filter((c) => {
      if (!restrictedByAuthor.has(c.authorId)) return true;
      return viewerIsOwnerOrMod || c.authorId === user.id;
    });
    return json({ items: nest(visible), viewerId: user.id });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const post = await prisma.post.findFirst({
      where: { id, status: "PUBLISHED", deletedAt: null },
    });
    if (!post) throw new HttpError(404, "Not found");
    if (await isBlockedEitherWay(user.id, post.authorId)) {
      throw new HttpError(403, "Forbidden");
    }
    const postDetails = post.details as { allowComments?: boolean } | null;
    if (postDetails?.allowComments === false && post.authorId !== user.id) {
      throw new HttpError(403, "Comments are turned off for this post");
    }
    const body = schema.parse(await req.json());
    if (body.parentId) {
      const parent = await prisma.comment.findFirst({
        where: { id: body.parentId, postId: id },
      });
      if (!parent) throw new HttpError(400, "Parent comment not found");
    }
    const comment = await prisma.comment.create({
      data: {
        postId: id,
        authorId: user.id,
        parentId: body.parentId,
        body: body.body,
      },
      include: {
        author: { select: { id: true, name: true, username: true, image: true } },
      },
    });
    await notify({
      userId: post.authorId,
      actorId: user.id,
      type: "COMMENT",
      entityId: id,
    });
    return json(comment, 201);
  } catch (error) {
    return handleRouteError(error);
  }
}
