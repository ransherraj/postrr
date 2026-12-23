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
import { mongoDb } from "@/lib/mongodb";

let uploadChunksPromise: ReturnType<typeof getUploadChunks> | undefined;
async function getUploadChunks() {
  const chunks = (await mongoDb()).collection<{ key: string; index: number; total: number; size: number; data: Buffer; createdAt: Date }>("upload_chunks");
  await chunks.createIndex({ createdAt: 1 }, { expireAfterSeconds: 86400 });
  return chunks;
}

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    await rateLimit(`upload-local:${user.id}`, 60, 60_000);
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
    const chunkIndexRaw = form.get("chunkIndex");
    const totalChunksRaw = form.get("totalChunks");
    if (chunkIndexRaw !== null && totalChunksRaw !== null) {
      const chunkIndex = Number(chunkIndexRaw);
      const totalChunks = Number(totalChunksRaw);
      if (!Number.isInteger(chunkIndex) || !Number.isInteger(totalChunks) || totalChunks < 1 || totalChunks > 40 || chunkIndex < 0 || chunkIndex >= totalChunks || file.size < 1 || file.size > 4 * 1024 * 1024) {
        throw new HttpError(400, "Invalid upload chunk");
      }
      uploadChunksPromise ??= getUploadChunks();
      const chunks = await uploadChunksPromise;
      const data = Buffer.from(await file.arrayBuffer());
      await chunks.updateOne({ _id: `${key}:${chunkIndex}` as never }, { $set: { key, index: chunkIndex, total: totalChunks, size: data.length, data, createdAt: new Date() } }, { upsert: true });
      if (chunkIndex !== totalChunks - 1) return json({ ok: true, received: chunkIndex + 1, total: totalChunks });
      const parts = await chunks.find({ key }).sort({ index: 1 }).toArray();
      if (parts.length !== totalChunks || parts.some((part, index) => part.index !== index || part.total !== totalChunks)) throw new HttpError(400, "Upload is missing a chunk. Please retry.");
      const complete = Buffer.concat(parts.map((part) => part.data));
      if (complete.length !== upload.size || complete.length > MAX_MEDIA_BYTES) throw new HttpError(400, "File size mismatch or exceeds the upload limit");
      try {
        const isRich = isRichMediaMime(upload.mimeType);
        validateDeclaredMedia(upload.mimeType, complete.length, upload.fileName ?? undefined, !isRich);
        if (isRich) assertMagicMatches(complete.subarray(0, 32), upload.mimeType);
      } catch (error) { throw new HttpError(400, error instanceof Error ? error.message : "Invalid media"); }
      await writeLocalObject(key, complete, upload.mimeType);
      await chunks.deleteMany({ key });
      return json({ ok: true, completed: true, key });
    }
    if (file.size > MAX_MEDIA_BYTES || file.size !== upload.size) {
      throw new HttpError(400, "File size mismatch or exceeds upload limit");
    }
    const head = Buffer.from(await file.slice(0, 32).arrayBuffer());
    try {
      const isRich = isRichMediaMime(upload.mimeType);
      validateDeclaredMedia(upload.mimeType, file.size, upload.fileName ?? undefined, !isRich);
      if (isRich) {
        assertMagicMatches(head, upload.mimeType);
      }
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : "Invalid media");
    }
    await writeLocalObject(key, file.stream(), upload.mimeType);
    return json({ ok: true, key });
  } catch (error) {
    return handleRouteError(error);
  }
}
