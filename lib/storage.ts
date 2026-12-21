import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { safeFilename } from "@/lib/media";

const driver = process.env.STORAGE_DRIVER ?? "local";
const localRoot = path.resolve(process.cwd(), "storage", "uploads");

export function resolveLocalPath(key: string): string {
  if (!key || key.includes("\0") || key.split(/[\\/]/).includes("..")) {
    throw new Error("Invalid storage key");
  }
  const resolved = path.resolve(localRoot, key);
  if (!resolved.startsWith(localRoot + path.sep)) {
    throw new Error("Invalid storage key");
  }
  return resolved;
}

function s3() {
  return new S3Client({
    region: process.env.S3_REGION || "auto",
    endpoint: process.env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID || "",
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY || "",
    },
  });
}

export function publicUrlForKey(key: string) {
  if (driver === "s3" && process.env.S3_PUBLIC_BASE_URL) {
    return `${process.env.S3_PUBLIC_BASE_URL.replace(/\/$/, "")}/${key}`;
  }
  return `/api/media/${key}`;
}

export async function createUploadTarget(userId: string, filename: string, mime: string) {
  const key = `${userId}/${new Date().toISOString().slice(0, 10)}/${randomUUID()}-${safeFilename(filename)}`;
  if (driver === "s3") {
    const command = new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: key,
      ContentType: mime,
    });
    const uploadUrl = await getSignedUrl(s3(), command, { expiresIn: 60 });
    return { key, uploadUrl, method: "PUT" as const, driver: "s3" as const };
  }
  return { key, uploadUrl: "/api/uploads/local", method: "POST" as const, driver: "local" as const };
}

export async function writeLocalObject(key: string, body: Buffer) {
  const dest = resolveLocalPath(key);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, body);
}

export async function deleteStoredObject(key: string) {
  const safeKey = resolveLocalPath(key);
  if (driver === "s3") {
    await s3().send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    return;
  }
  try { await unlink(safeKey); } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export async function readObjectHead(
  key: string,
  bytes = 32,
): Promise<{ head: Buffer; totalSize: number }> {
  if (driver === "s3") {
    const res = await s3().send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
        Range: `bytes=0-${bytes - 1}`,
      }),
    );
    const arr = await res.Body?.transformToByteArray();
    const match = res.ContentRange?.match(/\/(\d+)$/);
    const totalSize = match ? Number(match[1]) : Number(res.ContentLength ?? 0);
    return { head: Buffer.from(arr ?? []), totalSize };
  }
  const dest = resolveLocalPath(key);
  const info = await stat(dest);
  const file = await readFile(dest);
  return { head: file.subarray(0, bytes), totalSize: info.size };
}

export async function readFullObject(key: string): Promise<{ body: Buffer; contentType?: string }> {
  if (driver === "s3") {
    const res = await s3().send(
      new GetObjectCommand({
        Bucket: process.env.S3_BUCKET,
        Key: key,
      }),
    );
    const arr = await res.Body?.transformToByteArray();
    return { body: Buffer.from(arr ?? []), contentType: res.ContentType };
  }
  const dest = resolveLocalPath(key);
  return { body: await readFile(dest) };
}

export function isLocalStorage() {
  return driver !== "s3";
}
