import { describe, expect, it } from "vitest";
import { assertMagicMatches, detectMimeFromMagic, validateDeclaredMedia } from "@/lib/media";
import { resolveLocalPath } from "@/lib/storage";

describe("media validation", () => {
  it("rejects oversized or unknown types", () => {
    expect(() => validateDeclaredMedia("application/pdf", 12)).toThrow();
    expect(() => validateDeclaredMedia("image/jpeg", 11 * 1024 * 1024)).toThrow();
    expect(() => validateDeclaredMedia("image/jpeg", 12)).not.toThrow();
  });

  it("detects jpeg magic bytes", () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    expect(detectMimeFromMagic(jpeg)).toBe("image/jpeg");
    expect(() => assertMagicMatches(jpeg, "image/png")).toThrow();
    expect(() => assertMagicMatches(jpeg, "image/jpeg")).not.toThrow();
  });

  it("rejects path traversal in local storage keys", () => {
    expect(() => resolveLocalPath("../secret.txt")).toThrow();
    expect(() => resolveLocalPath("user/../../etc/passwd")).toThrow();
    expect(() => resolveLocalPath("user/2026-12-20/abc-photo.jpg")).not.toThrow();
  });

  it("allows safe arbitrary file extensions while blocking executables", () => {
    expect(() => validateDeclaredMedia("application/pdf", 1024, "resume.pdf", true)).not.toThrow();
    expect(() => validateDeclaredMedia("application/octet-stream", 512, "notes.xyz", true)).not.toThrow();
    expect(() => validateDeclaredMedia("application/octet-stream", 512, "malware.exe", true)).toThrow();
    expect(() => validateDeclaredMedia("text/html", 512, "evil.html", true)).toThrow();
    expect(() => validateDeclaredMedia("image/svg+xml", 512, "xss.svg", true)).toThrow();
  });
});
