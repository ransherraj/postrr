import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/origin";
import { canHideContent, canSoftDeletePost } from "@/lib/rbac";
import { postInclude, serializePost } from "@/lib/posts";
import { writeAudit } from "@/lib/audit";
import { blockedIdsFor } from "@/lib/visibility";

const patchSchema = z.object({
  caption: z.string().min(1).max(4000).optional(),
  details: z
    .object({
      location: z.string().max(120).optional(),
      tags: z.array(z.string().max(32)).max(12).optional(),
      link: z
        .string()
        .max(240)
        .refine((v) => v === "" || v.startsWith("https://") || v.startsWith("http://"))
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
        .refine((v) => v === "" || v.startsWith("https://") || v.startsWith("http://"))
        .optional(),
    })
    .optional(),
  hide: z.boolean().optional(),
});

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser();
    const { id } = await ctx.params;
    const post = await prisma.post.findUnique({
      where: { id },
      include: postInclude(user.id),
    });
    if (!post || post.status === "DELETED") throw new HttpError(404, "Not found");
    const blocked = await blockedIdsFor(user.id);
    if (blocked.has(post.authorId) && user.id !== post.authorId) {
      throw new HttpError(404, "Not found");
    }
    if (post.status === "HIDDEN" && user.id !== post.authorId && !canHideContent(user)) {
      throw new HttpError(404, "Not found");
    }
    const trackView = new URL(req.url).searchParams.get("view") === "1";
    let views = post.views;
    if (trackView && post.authorId !== user.id) {
      const bumped = await prisma.post.update({
        where: { id },
        data: { views: { increment: 1 } },
        select: { views: true },
      });
      views = bumped.views;
    }
    return json(serializePost({ ...post, views }, user.id));
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const post = await prisma.post.findUnique({ where: { id } });
    if (!post || post.status === "DELETED") throw new HttpError(404, "Not found");
    const body = patchSchema.parse(await req.json());

    if (body.hide !== undefined) {
      if (!canHideContent(user)) throw new HttpError(403, "Forbidden");
      const updated = await prisma.post.update({
        where: { id },
        data: { status: body.hide ? "HIDDEN" : "PUBLISHED" },
        include: postInclude(user.id),
      });
      await writeAudit({
        actorId: user.id,
        action: body.hide ? "HIDE_POST" : "UNHIDE_POST",
        entityType: "Post",
        entityId: id,
        ip: clientIp(req),
      });
      return json(serializePost(updated, user.id));
    }

    if (post.authorId !== user.id) throw new HttpError(403, "Forbidden");
    const updated = await prisma.post.update({
      where: { id },
      data: {
        caption: body.caption,
        details: body.details,
      },
      include: postInclude(user.id),
    });
    return json(serializePost(updated, user.id));
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { id } = await ctx.params;
    const post = await prisma.post.findUnique({ where: { id } });
    if (!post || post.status === "DELETED") throw new HttpError(404, "Not found");
    if (!canSoftDeletePost(user, post.authorId)) throw new HttpError(403, "Forbidden");
    await prisma.post.update({
      where: { id },
      data: { status: "DELETED", deletedAt: new Date() },
    });
    await writeAudit({
      actorId: user.id,
      action: "SOFT_DELETE_POST",
      entityType: "Post",
      entityId: id,
      ip: clientIp(req),
    });
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
