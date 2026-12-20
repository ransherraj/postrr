import { describe, expect, it } from "vitest";
import {
  assertOwnership,
  canAssignRole,
  canEditOwned,
  canSoftDeletePost,
  parseRole,
  sanitizeProfileInput,
} from "@/lib/rbac";
import { assertSameOrigin } from "@/lib/origin";

describe("RBAC", () => {
  it("never copies role from client input", () => {
    const safe = sanitizeProfileInput({
      name: "Ada",
      role: "ADMIN",
      email: "stolen@example.com",
      id: "hack",
      bio: "hello",
    });
    expect(safe).toEqual({ name: "Ada", bio: "hello" });
    expect(safe.role).toBeUndefined();
  });

  it("only admins can assign roles", () => {
    expect(canAssignRole({ id: "1", role: "USER" })).toBe(false);
    expect(canAssignRole({ id: "1", role: "MODERATOR" })).toBe(false);
    expect(canAssignRole({ id: "1", role: "ADMIN" })).toBe(true);
  });

  it("rejects unknown roles", () => {
    expect(parseRole("SUPERADMIN")).toBeNull();
    expect(parseRole("ADMIN")).toBe("ADMIN");
  });

  it("enforces ownership on edits", () => {
    expect(canEditOwned({ id: "a", role: "ADMIN" }, "b")).toBe(false);
    expect(canEditOwned({ id: "a", role: "USER" }, "a")).toBe(true);
  });

  it("allows moderators to soft-delete others' posts", () => {
    expect(canSoftDeletePost({ id: "mod", role: "MODERATOR" }, "author")).toBe(true);
    expect(canSoftDeletePost({ id: "user", role: "USER" }, "author")).toBe(false);
  });

  it("throws 403 when ownership check fails", () => {
    expect(() => assertOwnership({ id: "a", role: "USER" }, "b")).toThrow("Forbidden");
    expect(() => assertOwnership({ id: "a", role: "USER" }, "a")).not.toThrow();
  });

  it("rejects cross-origin mutating requests", () => {
    const bad = new Request("http://localhost:3000/api/posts", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(() => assertSameOrigin(bad)).toThrow("CSRF origin mismatch");

    const ok = new Request("http://localhost:3000/api/posts", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    });
    expect(() => assertSameOrigin(ok)).not.toThrow();
  });
});
