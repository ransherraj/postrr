import { z } from "zod";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { MAX_MEDIA_BYTES, assertMagicMatches, isRichMediaMime, mediaKind } from "@/lib/media";
import { publicUrlForKey, readObjectHead } from "@/lib/storage";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  uploadId: z.string().min(1),
});

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { uploadId } = bodySchema.parse(await req.json());
    const upload = await prisma.upload.findUnique({ where: { id: uploadId } });
    if (!upload || upload.userId !== user.id) {
      throw new HttpError(404, "Upload not found");
    }
    const { head, totalSize } = await readObjectHead(upload.key, 32);
    if (!Number.isFinite(totalSize) || totalSize <= 0 || totalSize > MAX_MEDIA_BYTES || totalSize !== upload.size) {
      await prisma.upload.update({
        where: { id: upload.id },
        data: { status: "REJECTED" },
      });
      throw new HttpError(400, "File size mismatch or exceeds 10MB");
    }
    if (isRichMediaMime(upload.mimeType)) {
      try {
        assertMagicMatches(head, upload.mimeType);
      } catch {
        await prisma.upload.update({
          where: { id: upload.id },
          data: { status: "REJECTED" },
        });
        throw new HttpError(400, "File content does not match declared type");
      }
    }
    const verified = await prisma.upload.update({
      where: { id: upload.id },
      data: { status: "VERIFIED" },
    });
    return json({
      uploadId: verified.id,
      key: verified.key,
      fileName: verified.fileName,
      url: publicUrlForKey(verified.key),
      mediaType: mediaKind(verified.mimeType),
      mimeType: verified.mimeType,
      size: verified.size,
    });
  } catch (error) {
    return handleRouteError(error);
  }
}
