import { createClient, type RedisClientType } from "redis";

const configured = process.env.REDIS_URL || process.env.REDIS_URI;
const redisUrl = configured?.trim().replace(/^['"]|['"]$/g, "").replace(/^redis-cli\s+-u\s+/, "").replace(/^['"]|['"]$/g, "");
type RedisGlobal = typeof globalThis & { postrrRedisClient?: RedisClientType; postrrRedisConnect?: Promise<void> };
const globalRedis = globalThis as RedisGlobal;
const client = globalRedis.postrrRedisClient ?? (redisUrl ? createClient({
  url: redisUrl,
  socket: {
    connectTimeout: 1400,
    reconnectStrategy: (retries) => retries > 2 ? new Error("Redis unavailable") : Math.min(100, retries * 50),
  },
  disableOfflineQueue: true,
}) : null);
if (client && !globalRedis.postrrRedisClient) {
  client.on("error", () => {});
  globalRedis.postrrRedisClient = client;
}

async function ensureConnected() {
  if (!client) throw new Error("Redis is not configured");
  if (client.isReady) return;
  if (!globalRedis.postrrRedisConnect) {
    globalRedis.postrrRedisConnect = client.connect().then(() => undefined).finally(() => { globalRedis.postrrRedisConnect = undefined; });
  }
  await globalRedis.postrrRedisConnect;
}

export async function redisGet<T>(key: string): Promise<T | null> {
  if (!client) return null;
  try {
    await ensureConnected();
    const value = await client.get(key);
    return value === null ? null : JSON.parse(value) as T;
  } catch { return null; }
}

export async function redisSet(key: string, value: unknown, ttlSeconds: number) {
  if (!client) return;
  try {
    await ensureConnected();
    await client.set(key, JSON.stringify(value), { EX: ttlSeconds });
  } catch { /* Cache failures must not block a request. */ }
}

export async function redisDel(key: string) {
  if (!client) return;
  try { await ensureConnected(); await client.del(key); } catch { /* Cache failures must not block a request. */ }
}
