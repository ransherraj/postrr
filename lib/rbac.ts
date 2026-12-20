import type { Role } from "@prisma/client";

export type Actor = { id: string; role: Role };

export function isModerator(actor: Actor): boolean {
  return actor.role === "MODERATOR" || actor.role === "ADMIN";
}

export function isAdmin(actor: Actor): boolean {
  return actor.role === "ADMIN";
}

export function canEditOwned(actor: Actor, ownerId: string): boolean {
  return actor.id === ownerId;
}

export function canSoftDeletePost(actor: Actor, authorId: string): boolean {
  return actor.id === authorId || isModerator(actor);
}

export function canHideContent(actor: Actor): boolean {
  return isModerator(actor);
}

export function canAssignRole(actor: Actor): boolean {
  return isAdmin(actor);
}

export function canAccessAdminQueue(actor: Actor): boolean {
  return isModerator(actor);
}

export function assertOwnership(actor: Actor, ownerId: string): void {
  if (actor.id !== ownerId) {
    throw Object.assign(new Error("Forbidden"), { status: 403 });
  }
}

export function sanitizeProfileInput(input: Record<string, unknown>) {
  const blocked = new Set([
    "role",
    "id",
    "email",
    "emailVerified",
    "accounts",
    "deletedAt",
  ]);
  const next: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!blocked.has(key)) next[key] = value;
  }
  return next;
}

export function parseRole(value: unknown): Role | null {
  if (value === "USER" || value === "MODERATOR" || value === "ADMIN") {
    return value;
  }
  return null;
}
