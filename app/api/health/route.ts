import { prisma } from "@/lib/prisma";
import { json } from "@/lib/errors";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return json({
      ok: true,
      service: "postrr",
      time: new Date().toISOString(),
    });
  } catch {
    return json({ ok: false, service: "postrr" }, 503);
  }
}
