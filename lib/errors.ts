import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export function handleRouteError(error: unknown) {
  if (error instanceof HttpError) {
    return json({ error: error.message }, error.status);
  }
  if (error instanceof ZodError) {
    return json({ error: "Invalid request", issues: error.flatten() }, 400);
  }
  const status = typeof error === "object" && error && "status" in error
    ? Number((error as { status: number }).status)
    : 500;
  if (status === 401) return json({ error: "Unauthorized" }, 401);
  if (status === 403) return json({ error: "Forbidden" }, 403);
  if (status === 404) return json({ error: "Not found" }, 404);
  console.error(error);
  return json({ error: "Internal server error" }, 500);
}
