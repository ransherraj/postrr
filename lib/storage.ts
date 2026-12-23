import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { randomUUID } from "node:crypto";
import { GridFSBucket } from "mongodb";
import { safeFilename } from "@/lib/media";
import { mongoDb } from "@/lib/mongodb";

const hasMongoUri = Boolean(process.env.MONGODB_URI || process.env.DATABASE_URL?.startsWith("mongodb"));
const driver = process.env.STORAGE_DRIVER ?? (hasMongoUri ? "mongodb" : "local");
const localRoot = path.resolve(process.cwd(), "storage", "uploads");

async function gridfs() {
  return new GridFSBucket(await mongoDb(), { bucketName: "media" });
}

async function streamToBuffer(stream: NodeJS.ReadableStream) {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  return Buffer.concat(chunks);
}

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
  if (driver === "mongodb") {
    return { key, uploadUrl: "/api/uploads/local", method: "POST" as const, driver: "mongodb" as const };
  }
  return { key, uploadUrl: "/api/uploads/local", method: "POST" as const, driver: "local" as const };
}

export async function writeLocalObject(key: string, body: Buffer | ReadableStream<Uint8Array>, contentType?: string) {
  if (driver === "mongodb") {
    const bucket = await gridfs();
    const previous = await bucket.find({ filename: key }).toArray();
    await Promise.all(previous.map((file) => bucket.delete(file._id)));
    await new Promise<void>((resolve, reject) => {
      const stream = bucket.openUploadStream(key, { metadata: { key, contentType } });
      stream.once("error", reject);
      stream.once("finish", () => resolve());
      if (Buffer.isBuffer(body)) stream.end(body);
      else Readable.fromWeb(body as import("node:stream/web").ReadableStream<Uint8Array>).pipe(stream);
    });
    return;
  }
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(await new Response(body).arrayBuffer());
  const dest = resolveLocalPath(key);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, bytes);
}

export async function writeStoredObject(key: string, body: Buffer, contentType: string) {
  if (driver === "s3") {
    await s3().send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: body, ContentType: contentType }));
    return;
  }
  await writeLocalObject(key, body, contentType);
}

export async function deleteStoredObject(key: string) {
  if (driver === "s3") {
    await s3().send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    return;
  }
  if (driver === "mongodb") {
    const bucket = await gridfs();
    const files = await bucket.find({ filename: key }).toArray();
    await Promise.all(files.map((file) => bucket.delete(file._id)));
    return;
  }
  const safeKey = resolveLocalPath(key);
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
  if (driver === "mongodb") {
    const bucket = await gridfs();
    const file = await bucket.find({ filename: key }).sort({ uploadDate: -1 }).limit(1).next();
    if (!file) throw new Error("Stored media not found");
    const body = await streamToBuffer(bucket.openDownloadStream(file._id));
    return { head: body.subarray(0, bytes), totalSize: file.length };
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
  if (driver === "mongodb") {
    const bucket = await gridfs();
    const file = await bucket.find({ filename: key }).sort({ uploadDate: -1 }).limit(1).next();
    if (!file) throw new Error("Stored media not found");
    return { body: await streamToBuffer(bucket.openDownloadStream(file._id)), contentType: file.metadata?.contentType as string | undefined };
  }
  const dest = resolveLocalPath(key);
  return { body: await readFile(dest) };
}

export async function readObjectRange(key: string, start: number, end: number): Promise<{ body: Buffer; size: number; contentType?: string }> {
  if (driver === "s3") {
    const head = await s3().send(new HeadObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    const result = await s3().send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Range: `bytes=${start}-${end}` }));
    const arr = await result.Body?.transformToByteArray();
    return { body: Buffer.from(arr ?? []), size: Number(head.ContentLength ?? 0), contentType: head.ContentType };
  }
  if (driver === "mongodb") {
    const bucket = await gridfs();
    const file = await bucket.find({ filename: key }).sort({ uploadDate: -1 }).limit(1).next();
    if (!file) throw new Error("Stored media not found");
    return { body: await streamToBuffer(bucket.openDownloadStream(file._id, { start, end: end + 1 })), size: file.length, contentType: file.metadata?.contentType as string | undefined };
  }
  const info = await stat(resolveLocalPath(key));
  const body = await readFile(resolveLocalPath(key));
  return { body: body.subarray(start, end + 1), size: info.size };
}

export function isLocalStorage() {
  return driver !== "s3";
}
