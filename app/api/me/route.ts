import { z } from "zod";
import { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { prisma } from "@/lib/prisma";
import { sanitizeProfileInput } from "@/lib/rbac";
import { deleteStoredObject } from "@/lib/storage";

const safeHttpUrl = z
  .string()
  .max(200)
  .refine(
    (value) => value === "" || value.startsWith("https://") || value.startsWith("http://"),
    "Must start with http:// or https://",
  );

const socialLinksSchema = z.object({
  instagram: safeHttpUrl.optional(),
  linkedin: safeHttpUrl.optional(),
  x: safeHttpUrl.optional(),
  youtube: safeHttpUrl.optional(),
  github: safeHttpUrl.optional(),
  tiktok: safeHttpUrl.optional(),
});

const patchSchema = z.object({
  username: z.string().min(3).max(24).regex(/^[a-z0-9_]+$/).optional(),
  name: z.string().min(1).max(80).optional(),
  bio: z.string().max(280).optional(),
  location: z.string().max(120).optional(),
  website: safeHttpUrl.optional(),
  designation: z.string().max(120).optional(),
  socialLinks: socialLinksSchema.optional(),
  image: z.string().max(1_400_000).refine((value) =>
    value.startsWith("https://") || value.startsWith("http://") || /^\/api\/media\/[a-zA-Z0-9._/-]+$/.test(value) || /^data:image\/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$/.test(value),
    "Use an image URL or a Postrr media link",
  ).optional(),
  isPrivate: z.boolean().optional(),
  allowMessagesFrom: z.enum(["EVERYONE", "FOLLOWERS", "NOBODY"]).optional(),
  showActivityStatus: z.boolean().optional(),
  notifyLikes: z.boolean().optional(),
  notifyComments: z.boolean().optional(),
  notifyFollows: z.boolean().optional(),
  notifyMessages: z.boolean().optional(),
  theme: z.enum(["dark", "midnight", "light"]).optional(),
  role: z.unknown().optional(),
});

export async function GET(req: Request) {
  try {
    const user = await requireUser();
    const withSafety = new URL(req.url).searchParams.get("safety") === "1";
    const base = {
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
      bio: user.bio,
      location: user.location,
      website: user.website,
      designation: user.designation,
      socialLinks: user.socialLinks,
      image: user.image,
      role: user.role,
      onboardingComplete: user.onboardingComplete,
      isPrivate: user.isPrivate,
      allowMessagesFrom: user.allowMessagesFrom,
      showActivityStatus: user.showActivityStatus,
      notifyLikes: user.notifyLikes,
      notifyComments: user.notifyComments,
      notifyFollows: user.notifyFollows,
      notifyMessages: user.notifyMessages,
      theme: user.theme,
      createdAt: user.createdAt,
    };
    if (!withSafety) return json(base);
    const [blocked, restricted, muted] = await Promise.all([
      prisma.block.findMany({
        where: { blockerId: user.id },
        include: { blocked: { select: { id: true, name: true, username: true, image: true } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.restrict.findMany({
        where: { restricterId: user.id },
        include: { restricted: { select: { id: true, name: true, username: true, image: true } } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.mute.findMany({
        where: { muterId: user.id },
        include: { muted: { select: { id: true, name: true, username: true, image: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return json({
      ...base,
      safety: {
        blocked: blocked.map((r) => r.blocked),
        restricted: restricted.map((r) => r.restricted),
        muted: muted.map((r) => r.muted),
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function PATCH(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const parsed = patchSchema.parse(await req.json());
    const safe = sanitizeProfileInput(parsed);
    let updated;
    try { updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        username: parsed.username,
        name: typeof safe.name === "string" ? safe.name : undefined,
        bio: typeof safe.bio === "string" ? safe.bio : undefined,
        location: typeof safe.location === "string" ? safe.location : undefined,
        website: typeof safe.website === "string" ? safe.website : undefined,
        designation: typeof safe.designation === "string" ? safe.designation : undefined,
        socialLinks: parsed.socialLinks ? JSON.parse(JSON.stringify(parsed.socialLinks)) as Prisma.InputJsonValue : undefined,
        image: typeof safe.image === "string" ? safe.image : undefined,
        isPrivate: typeof safe.isPrivate === "boolean" ? safe.isPrivate : undefined,
        allowMessagesFrom:
          safe.allowMessagesFrom === "EVERYONE" ||
          safe.allowMessagesFrom === "FOLLOWERS" ||
          safe.allowMessagesFrom === "NOBODY"
            ? safe.allowMessagesFrom
            : undefined,
        showActivityStatus:
          typeof safe.showActivityStatus === "boolean" ? safe.showActivityStatus : undefined,
        notifyLikes: typeof safe.notifyLikes === "boolean" ? safe.notifyLikes : undefined,
        notifyComments: typeof safe.notifyComments === "boolean" ? safe.notifyComments : undefined,
        notifyFollows: typeof safe.notifyFollows === "boolean" ? safe.notifyFollows : undefined,
        notifyMessages: typeof safe.notifyMessages === "boolean" ? safe.notifyMessages : undefined,
        theme:
          safe.theme === "dark" || safe.theme === "midnight" || safe.theme === "light"
            ? safe.theme
            : undefined,
      },
    }); } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new HttpError(409, "That username is already taken.");
      throw error;
    }
    return json({
      ok: true,
      username: updated.username,
      role: updated.role,
      theme: updated.theme,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

export async function DELETE(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const keys = await prisma.$transaction(async (tx) => {
      const [uploads, posts, memberships] = await Promise.all([
        tx.upload.findMany({ where: { userId: user.id }, select: { key: true } }),
        tx.post.findMany({ where: { authorId: user.id }, select: { mediaKey: true } }),
        tx.conversationMember.findMany({ where: { userId: user.id }, select: { conversationId: true } }),
      ]);
      await Promise.all([
        tx.auditLog.deleteMany({ where: { OR: [{ actorId: user.id }, { entityId: user.id }] } }),
        tx.report.deleteMany({ where: { targetType: "USER", targetId: user.id } }),
      ]);
      await tx.user.delete({ where: { id: user.id } });
      const conversationIds = memberships.map((item) => item.conversationId);
      if (conversationIds.length) {
        await tx.conversation.deleteMany({ where: { id: { in: conversationIds }, members: { none: {} } } });
      }
      return [...new Set([...uploads.map((upload) => upload.key), ...posts.flatMap((post) => post.mediaKey ? [post.mediaKey] : [])])];
    });

    // Database records are already gone; clean up associated files without making
    // a storage outage turn a completed account deletion into a misleading failure.
    await Promise.allSettled(keys.map((key) => deleteStoredObject(key)));
    return json({ ok: true });
  } catch (error) {
    return handleRouteError(error);
  }
}
