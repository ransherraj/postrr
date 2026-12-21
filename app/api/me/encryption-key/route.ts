import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/session";
import { assertSameOrigin } from "@/lib/origin";
import { handleRouteError, json } from "@/lib/errors";

const schema = z.object({ publicKey: z.string().min(300).max(2000) });
export async function PUT(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const { publicKey } = schema.parse(await req.json());
    await prisma.user.update({ where: { id: user.id }, data: { encryptionPublicKey: publicKey } });
    return json({ ok: true });
  } catch (error) { return handleRouteError(error); }
}
