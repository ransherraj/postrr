export function allowedOrigins() {
  return [
    process.env.NEXTAUTH_URL,
    process.env.APP_URL,
    process.env.URL,
    process.env.DEPLOY_PRIME_URL,
    "http://localhost:3000",
  ]
    .filter((value): value is string => Boolean(value))
    .map((value) => {
      try {
        return new URL(value).origin;
      } catch {
        return null;
      }
    })
    .filter((value): value is string => Boolean(value));
}

export function assertSameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return;
  const allowed = new Set(allowedOrigins());
  try {
    allowed.add(new URL(req.url).origin);
    if (!allowed.has(new URL(origin).origin)) {
      throw Object.assign(new Error("CSRF origin mismatch"), { status: 403 });
    }
  } catch (error) {
    if (error instanceof Error && "status" in error) throw error;
    throw Object.assign(new Error("CSRF origin mismatch"), { status: 403 });
  }
}

export function clientIp(req: Request) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
