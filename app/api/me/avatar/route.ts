import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertSameOrigin } from "@/lib/origin";
import { handleRouteError, HttpError, json } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { assertMagicMatches, isRichMediaMime, safeFilename, validateDeclaredMedia } from "@/lib/media";
import { publicUrlForKey, writeStoredObject } from "@/lib/storage";

const schema = z.object({ image: z.string().min(40).max(1_400_000) });

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(`avatar-upload:${user.id}`, 10, 60_000);
    const { image } = schema.parse(await req.json());
    const match = image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!match) throw new HttpError(400, "Upload a JPEG, PNG, or WebP image.");
    const mimeType = match[1];
    const bytes = Buffer.from(match[2], "base64");
    try {
      validateDeclaredMedia(mimeType, bytes.length, "profile.webp");
      if (!isRichMediaMime(mimeType)) throw new Error("Unsupported image type");
      assertMagicMatches(bytes.subarray(0, 32), mimeType);
    } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Invalid profile image"); }

    const key = `${user.id}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}-${safeFilename("profile.webp")}`;
    const upload = await prisma.upload.create({
      data: { userId: user.id, key, fileName: "profile.webp", mimeType, size: bytes.length },
    });
    try {
      await writeStoredObject(key, bytes, mimeType);
      const url = publicUrlForKey(key);
      await prisma.$transaction([
        prisma.upload.update({ where: { id: upload.id }, data: { status: "VERIFIED" } }),
        prisma.user.update({ where: { id: user.id }, data: { image: url } }),
      ]);
      return json({ ok: true, image: url });
    } catch (error) {
      await prisma.upload.delete({ where: { id: upload.id } }).catch(() => {});
      throw error;
    }
  } catch (error) {
    return handleRouteError(error);
  }
}
