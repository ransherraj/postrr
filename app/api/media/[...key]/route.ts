import { readFullObject, readObjectRange } from "@/lib/storage";
import { isRichMediaMime, safeFilename } from "@/lib/media";
import { prisma } from "@/lib/prisma";
import { redisGet, redisSet } from "@/lib/redis-cache";

export async function GET(req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key } = await ctx.params;
  if (key.some((seg) => !seg || seg === ".." || seg === ".")) {
    return new Response("Not found", { status: 404 });
  }
  const objectKey = key.join("/");
  const cacheKey = `media-meta:v1:${objectKey}`;
  const upload = await redisGet<{ status: string; mimeType: string; fileName: string | null }>(cacheKey) ??
    await prisma.upload.findUnique({ where: { key: objectKey }, select: { status: true, mimeType: true, fileName: true } });
  if (!upload || upload.status !== "VERIFIED") {
    return new Response("Not found", { status: 404 });
  }
  void redisSet(cacheKey, upload, 300);
  const forceDownload = new URL(req.url).searchParams.get("download") === "1";
  const safeName = safeFilename(upload.fileName || key[key.length - 1] || "file");
  const isRich = isRichMediaMime(upload.mimeType);
  try {
    const rangeHeader = req.headers.get("range");
    const range = rangeHeader?.match(/^bytes=(\d*)-(\d*)$/);
    if (range) {
      const { size } = await readObjectRange(objectKey, 0, 0);
      const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2] || 0));
      const end = range[2] && range[1] ? Math.min(size - 1, Number(range[2])) : Math.min(size - 1, start + 1024 * 1024 - 1);
      if (start >= size || end < start) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      const part = await readObjectRange(objectKey, start, end);
      const headers: Record<string, string> = {
        "Content-Type": isRich ? upload.mimeType : "application/octet-stream",
        "Content-Length": String(part.body.length),
        "Content-Range": `bytes ${start}-${start + part.body.length - 1}/${size}`,
        "Accept-Ranges": "bytes",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=31536000, immutable",
      };
      return new Response(new Uint8Array(part.body), { status: 206, headers });
    }
    const file = await readFullObject(objectKey);
    const headers: Record<string, string> = {
      "Content-Type": isRich ? upload.mimeType : "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Accept-Ranges": "bytes",
    };
    if (!isRich || forceDownload) {
      headers["Content-Disposition"] = `attachment; filename="${safeName}"`;
    }
    return new Response(new Uint8Array(file.body), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
