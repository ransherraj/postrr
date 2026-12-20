import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { rateLimit } from "@/lib/rate-limit";
import {
  MAX_MEDIA_BYTES,
  assertMagicMatches,
  isRichMediaMime,
  validateDeclaredMedia,
} from "@/lib/media";
import { isLocalStorage, writeLocalObject } from "@/lib/storage";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(`upload-local:${user.id}`, 20, 60_000);
    if (!isLocalStorage()) {
      throw new HttpError(400, "Local storage is disabled");
    }
    const form = await req.formData();
    const key = String(form.get("key") || "");
    const file = form.get("file");
    if (!key || !(file instanceof File)) {
      throw new HttpError(400, "Missing file");
    }
    const upload = await prisma.upload.findUnique({ where: { key } });
    if (!upload || upload.userId !== user.id) {
      throw new HttpError(403, "Upload key is not owned by this user");
    }
    if (file.size > MAX_MEDIA_BYTES || file.size !== upload.size) {
      throw new HttpError(400, "File size mismatch or exceeds 10MB");
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    try {
      const isRich = isRichMediaMime(upload.mimeType);
      validateDeclaredMedia(upload.mimeType, buffer.length, upload.fileName ?? undefined, !isRich);
      if (isRich) {
        assertMagicMatches(buffer.subarray(0, 32), upload.mimeType);
      }
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Invalid media");
    }
    await writeLocalObject(key, buffer);
    return json({ ok: true, key });
  } catch (error) {
    return handleRouteError(error);
  }
}
