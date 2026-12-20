import { readFullObject } from "@/lib/storage";
import { isRichMediaMime, safeFilename } from "@/lib/media";
import { prisma } from "@/lib/prisma";

export async function GET(req: Request, ctx: { params: Promise<{ key: string[] }> }) {
  const { key } = await ctx.params;
  if (key.some((seg) => !seg || seg === ".." || seg === ".")) {
    return new Response("Not found", { status: 404 });
  }
  const objectKey = key.join("/");
  const upload = await prisma.upload.findUnique({ where: { key: objectKey } });
  if (!upload || upload.status !== "VERIFIED") {
    return new Response("Not found", { status: 404 });
  }
  const forceDownload = new URL(req.url).searchParams.get("download") === "1";
  const safeName = safeFilename(upload.fileName || key[key.length - 1] || "file");
  const isRich = isRichMediaMime(upload.mimeType);
  try {
    const file = await readFullObject(objectKey);
    const headers: Record<string, string> = {
      "Content-Type": isRich ? upload.mimeType : "application/octet-stream",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=31536000, immutable",
    };
    if (!isRich || forceDownload) {
      headers["Content-Disposition"] = `attachment; filename="${safeName}"`;
    }
    return new Response(new Uint8Array(file.body), { headers });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}
