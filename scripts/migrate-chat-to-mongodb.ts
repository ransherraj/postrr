import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
type MigratedMessage = { _id: string; conversationId: string; senderId: string; body: string; createdAt: Date; deletedAt: Date | null };
let disconnectPrisma: (() => Promise<void>) | undefined;

async function main() {
  const [{ PrismaClient }, { mongoDb }] = await Promise.all([
    import("@prisma/client"),
    import("../lib/mongodb"),
  ]);
  const prisma = new PrismaClient();
  disconnectPrisma = () => prisma.$disconnect();
  const destination = (await mongoDb()).collection<MigratedMessage>("chat_messages");
  const batchSize = 500;
  let cursor: string | undefined;
  let copied = 0;

  while (true) {
    const rows = await prisma.message.findMany({
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: "asc" },
      take: batchSize,
    });
    if (!rows.length) break;
    const operations = rows.map((row) => ({
      updateOne: {
        filter: { _id: row.id },
        update: {
          $setOnInsert: {
            _id: row.id,
            conversationId: row.conversationId,
            senderId: row.senderId,
            body: row.body,
            createdAt: row.createdAt,
            deletedAt: row.deletedAt,
          },
        },
        upsert: true,
      },
    }));
    await destination.bulkWrite(operations, { ordered: false });
    copied += rows.length;
    cursor = rows[rows.length - 1].id;
    console.log(`Copied ${copied} messages`);
  }
  await prisma.$disconnect();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => disconnectPrisma?.());
