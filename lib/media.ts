import { MAX_MEDIA_BYTES } from "@/lib/constants";

export { MAX_MEDIA_BYTES };

export const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
]);

export const BLOCKED_EXTENSIONS = new Set([
  ".exe", ".bat", ".cmd", ".com", ".msi", ".ps1", ".sh", ".vbs",
  ".js", ".mjs", ".cjs", ".hta", ".scr", ".jar", ".dll", ".pif",
  ".reg", ".wsf", ".php", ".html", ".htm", ".svg",
]);

export function fileExtension(name: string): string {
  const idx = name.lastIndexOf(".");
  if (idx < 0) return "";
  return name.slice(idx).toLowerCase();
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value >= 10 || unit === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

export function isRichMediaMime(mime: string): boolean {
  return ALLOWED_MIME.has(mime);
}

const MAGIC: { mime: string; test: (b: Buffer) => boolean }[] = [
  { mime: "image/jpeg", test: (b) => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  {
    mime: "image/gif",
    test: (b) => b.subarray(0, 6).toString("ascii") === "GIF87a" || b.subarray(0, 6).toString("ascii") === "GIF89a",
  },
  {
    mime: "image/webp",
    test: (b) =>
      b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP",
  },
  {
    mime: "video/mp4",
    test: (b) => b.length >= 12 && b.subarray(4, 8).toString("ascii") === "ftyp",
  },
  {
    mime: "video/webm",
    test: (b) => b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3,
  },
];

export function mediaKind(mime: string): "IMAGE" | "VIDEO" | "DOCUMENT" {
  if (mime.startsWith("video/") && ALLOWED_MIME.has(mime)) return "VIDEO";
  if (mime.startsWith("image/") && ALLOWED_MIME.has(mime)) return "IMAGE";
  return "DOCUMENT";
}

export function validateDeclaredMedia(mime: string, size: number, filename?: string, allowAnyFile = false) {
  if (!Number.isFinite(size) || size <= 0 || size > MAX_MEDIA_BYTES) {
    throw new Error("File must be between 1 byte and 10MB");
  }
  if (ALLOWED_MIME.has(mime)) return;
  if (!allowAnyFile) {
    throw new Error("Unsupported media type");
  }
  if (filename) {
    const ext = fileExtension(filename);
    if (ext && BLOCKED_EXTENSIONS.has(ext)) {
      throw new Error(`File extension ${ext} is blocked for security`);
    }
  }
}

export function detectMimeFromMagic(bytes: Buffer): string | null {
  const match = MAGIC.find((entry) => entry.test(bytes));
  return match?.mime ?? null;
}

export function assertMagicMatches(bytes: Buffer, declaredMime: string) {
  const detected = detectMimeFromMagic(bytes);
  if (!detected || detected !== declaredMime) {
    throw new Error("File content does not match declared type");
  }
}

export function safeFilename(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "upload";
}
