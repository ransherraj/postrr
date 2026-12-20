import { z } from "zod";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin, clientIp } from "@/lib/origin";
import { rateLimit } from "@/lib/rate-limit";
import { isRichMediaMime, safeFilename, validateDeclaredMedia } from "@/lib/media";
import { createUploadTarget } from "@/lib/storage";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  filename: z.string().min(1).max(180),
  mimeType: z.string().max(120).optional().default("application/octet-stream"),
  size: z.number().int().positive(),
  checksum: z.string().max(128).optional(),
  allowAnyFile: z.boolean().optional().default(false),
});

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(`upload:${user.id}`, 20, 60_000);
    const body = bodySchema.parse(await req.json());
    const declaredMime = body.mimeType || "application/octet-stream";
    const storedMime = isRichMediaMime(declaredMime) ? declaredMime : "application/octet-stream";
    try {
      validateDeclaredMedia(declaredMime, body.size, body.filename, body.allowAnyFile);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Invalid media");
    }
    const target = await createUploadTarget(user.id, body.filename, storedMime);
    const upload = await prisma.upload.create({
      data: {
        userId: user.id,
        key: target.key,
        fileName: safeFilename(body.filename),
        mimeType: storedMime,
        size: body.size,
        checksum: body.checksum,
      },
    });
    return json({
      uploadId: upload.id,
      key: target.key,
      fileName: upload.fileName,
      uploadUrl: target.uploadUrl,
      method: target.method,
      driver: target.driver,
      headers: { "Content-Type": storedMime },
      ip: clientIp(req),
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
