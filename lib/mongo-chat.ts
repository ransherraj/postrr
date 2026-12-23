import { randomUUID } from "node:crypto";
import type { Collection, Filter } from "mongodb";
import { mongoDb } from "@/lib/mongodb";

export type MongoMessage = {
  _id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: Date;
  deletedAt: Date | null;
};

let collectionPromise: Promise<Collection<MongoMessage>> | undefined;
export async function messagesCollection() {
  if (!collectionPromise) {
    collectionPromise = mongoDb().then(async (db) => {
      const collection = db.collection<MongoMessage>("chat_messages");
      await Promise.all([
        collection.createIndex({ conversationId: 1, createdAt: 1, _id: 1 }),
        collection.createIndex({ conversationId: 1, senderId: 1, createdAt: -1 }),
      ]);
      return collection;
    });
  }
  return collectionPromise;
}

export async function getChatMessages(conversationId: string, after?: { createdAt: Date; id: string }, limit = 40) {
  const filter: Filter<MongoMessage> = {
    conversationId,
    deletedAt: null,
    ...(after ? { $or: [
      { createdAt: { $gt: after.createdAt } },
      { createdAt: after.createdAt, _id: { $gt: after.id } },
    ] } : {}),
  };
  return (await messagesCollection()).find(filter).sort({ createdAt: 1, _id: 1 }).limit(limit).toArray();
}

export async function addChatMessage(conversationId: string, senderId: string, body: string) {
  const message: MongoMessage = { _id: randomUUID(), conversationId, senderId, body, createdAt: new Date(), deletedAt: null };
  await (await messagesCollection()).insertOne(message);
  return message;
}

export async function countUnreadMessages(conversationId: string, userId: string, after: Date) {
  return (await messagesCollection()).countDocuments({ conversationId, senderId: { $ne: userId }, deletedAt: null, createdAt: { $gt: after } });
}

export async function lastChatMessage(conversationId: string) {
  return (await messagesCollection()).findOne({ conversationId, deletedAt: null }, { sort: { createdAt: -1, _id: -1 } });
}

export async function chatSummaries(rows: Array<{ conversationId: string; lastReadAt: Date }>, userId: string) {
  if (!rows.length) return new Map<string, { lastMessage: MongoMessage; unread: number }>();
  const branches = rows.map((row) => ({ case: { $eq: ["$conversationId", row.conversationId] }, then: row.lastReadAt }));
  const summaries = await (await messagesCollection()).aggregate<{ _id: string; last: MongoMessage; unread: number }>([
    { $match: { conversationId: { $in: rows.map((row) => row.conversationId) }, deletedAt: null } },
    { $set: { readAt: { $switch: { branches, default: new Date(0) } } } },
    { $sort: { createdAt: -1, _id: -1 } },
    { $group: { _id: "$conversationId", last: { $first: "$$ROOT" }, unread: { $sum: { $cond: [{ $and: [{ $gt: ["$createdAt", "$readAt"] }, { $ne: ["$senderId", userId] }] }, 1, 0] } } } },
  ]).toArray();
  return new Map(summaries.map((item) => [item._id, { lastMessage: item.last, unread: item.unread }]));
}
