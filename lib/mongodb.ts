import { MongoClient, type Db } from "mongodb";

const configuredUri = process.env.MONGODB_URI || process.env.Mongo_URI ||
  (process.env.DATABASE_URL?.startsWith("mongodb") ? process.env.DATABASE_URL : undefined);

if (!configuredUri) {
  throw new Error("MongoDB is not configured. Set MONGODB_URI (recommended) or Mongo_URI in the Netlify environment variables, then redeploy.");
}
const uri: string = configuredUri;

const globalForMongo = globalThis as typeof globalThis & { postrrMongo?: Promise<MongoClient> };
const clientPromise = globalForMongo.postrrMongo ?? new MongoClient(uri, {
  maxPoolSize: 30, minPoolSize: 2, retryWrites: true,
}).connect();
if (process.env.NODE_ENV !== "production") globalForMongo.postrrMongo = clientPromise;

export async function mongoDb(): Promise<Db> {
  const client = await clientPromise;
  const configuredDb = process.env.MONGODB_DB;
  if (configuredDb) return client.db(configuredDb);
  const fromUri = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]*)/)?.[1];
  return client.db(fromUri || "postrr");
}
