import { z } from "zod";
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
    const clash = await prisma.user.findFirst({
      where: { username: safe.username, NOT: { id: user.id } },
    });
    if (clash) throw new HttpError(409, "Username already taken");
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        username: safe.username,
        name: safe.name,
        bio: safe.bio ?? user.bio,
        onboardingComplete: true,
      },
    });
    return json({ ok: true, username: updated.username, role: updated.role });
  } catch (error) {
    return handleRouteError(error);
  }
}
