import { z } from "zod";
import { Prisma } from "@prisma/client";
import { requireUser } from "@/lib/session";
import { handleRouteError, json, HttpError } from "@/lib/errors";
import { assertSameOrigin } from "@/lib/origin";
import { prisma } from "@/lib/prisma";
import { sanitizeProfileInput } from "@/lib/rbac";

const schema = z.object({
  username: z
    .string()
    .min(3)
    .max(24)
    .regex(/^[a-z0-9_]+$/),
  name: z.string().min(1).max(80),
  bio: z.string().max(280).optional(),
  image: z.string().max(1_400_000).regex(/^data:image\/(jpeg|png|webp);base64,/).optional(),
  role: z.unknown().optional(),
});

export async function POST(req: Request) {
  try {
    assertSameOrigin(req);
    const user = await requireUser();
    const parsed = schema.parse(await req.json());
    const safe = sanitizeProfileInput(parsed) as {
      username: string;
      name: string;
      bio?: string;
    };
    let updated;
    try {
      updated = await prisma.user.update({
        where: { id: user.id },
        data: {
          username: safe.username,
          name: safe.name,
          bio: safe.bio ?? user.bio,
          ...(parsed.image ? { image: parsed.image } : {}),
          onboardingComplete: true,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new HttpError(409, "Username already taken");
      }
      throw error;
    }
    return json({ ok: true, username: updated.username, role: updated.role });
  } catch (error) {
    return handleRouteError(error);
  }
}
