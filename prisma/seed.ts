import { PrismaClient, Role, ConversationType, MediaType, PostStatus } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.rateLimitHit.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.report.deleteMany();
  await prisma.message.deleteMany();
  await prisma.conversationMember.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.bookmark.deleteMany();
  await prisma.like.deleteMany();
  await prisma.comment.deleteMany();
  await prisma.post.deleteMany();
  await prisma.follow.deleteMany();
  await prisma.block.deleteMany();
  await prisma.mute.deleteMany();
  await prisma.upload.deleteMany();
  await prisma.session.deleteMany();
  await prisma.account.deleteMany();
  await prisma.user.deleteMany();

  const admin = await prisma.user.create({
    data: {
      email: "admin@postrr.dev",
      name: "Postrr Admin",
      username: "admin",
      bio: "Platform steward. Roles are assigned server-side only.",
      role: Role.ADMIN,
      onboardingComplete: true,
      image: "https://api.dicebear.com/9.x/initials/svg?seed=Admin",
    },
  });

  const moderator = await prisma.user.create({
    data: {
      email: "mod@postrr.dev",
      name: "Riley Moderator",
      username: "riley",
      bio: "Keeps the feed kind and on-policy.",
      role: Role.MODERATOR,
      onboardingComplete: true,
      image: "https://api.dicebear.com/9.x/initials/svg?seed=Riley",
    },
  });

  const alice = await prisma.user.create({
    data: {
      email: "alice@postrr.dev",
      name: "Alice Nguyen",
      username: "alice",
      bio: "City walks, film grain, and long captions.",
      location: "Lisbon",
      role: Role.USER,
      onboardingComplete: true,
      image: "https://api.dicebear.com/9.x/lorelei/svg?seed=Alice",
    },
  });

  const bob = await prisma.user.create({
    data: {
      email: "bob@postrr.dev",
      name: "Bob Okonkwo",
      username: "bob",
      bio: "Cooking notes and weekend rides.",
      location: "Lagos",
      role: Role.USER,
      onboardingComplete: true,
      image: "https://api.dicebear.com/9.x/lorelei/svg?seed=Bob",
    },
  });

  const cara = await prisma.user.create({
    data: {
      email: "cara@postrr.dev",
      name: "Cara Singh",
      username: "cara",
      bio: "Product sketches and group chats.",
      location: "Toronto",
      role: Role.USER,
      onboardingComplete: true,
      image: "https://api.dicebear.com/9.x/lorelei/svg?seed=Cara",
    },
  });

  await prisma.follow.createMany({
    data: [
      { followerId: alice.id, followingId: bob.id },
      { followerId: alice.id, followingId: cara.id },
      { followerId: bob.id, followingId: alice.id },
      { followerId: cara.id, followingId: alice.id },
      { followerId: cara.id, followingId: bob.id },
    ],
  });

  const post1 = await prisma.post.create({
    data: {
      authorId: alice.id,
      caption: "Golden hour on the river wall. No filter — just patience.",
      details: { location: "Lisbon waterfront", tags: ["goldenhour", "film"] },
      mediaType: MediaType.NONE,
      status: PostStatus.PUBLISHED,
    },
  });

  const post2 = await prisma.post.create({
    data: {
      authorId: bob.id,
      caption: "Pepper stew, extra ginger, Sunday playlist on loop.",
      details: { location: "Home kitchen", tags: ["food"] },
      mediaType: MediaType.NONE,
      status: PostStatus.PUBLISHED,
    },
  });

  const post3 = await prisma.post.create({
    data: {
      authorId: cara.id,
      caption: "Shipping the messy first version. Feedback welcome.",
      details: { tags: ["buildinpublic"] },
      mediaType: MediaType.NONE,
      status: PostStatus.PUBLISHED,
    },
  });

  await prisma.like.createMany({
    data: [
      { userId: bob.id, postId: post1.id },
      { userId: cara.id, postId: post1.id },
      { userId: alice.id, postId: post2.id },
    ],
  });

  const parent = await prisma.comment.create({
    data: {
      postId: post1.id,
      authorId: bob.id,
      body: "The light on the stone is unreal.",
    },
  });

  await prisma.comment.create({
    data: {
      postId: post1.id,
      authorId: cara.id,
      parentId: parent.id,
      body: "Agreed — looks like a still from a movie.",
    },
  });

  await prisma.bookmark.create({
    data: { userId: cara.id, postId: post2.id },
  });

  const direct = await prisma.conversation.create({
    data: {
      type: ConversationType.DIRECT,
      members: {
        create: [{ userId: alice.id }, { userId: bob.id }],
      },
      messages: {
        create: {
          senderId: alice.id,
          body: "You still bringing the stew recipe tonight?",
        },
      },
    },
  });

  await prisma.conversation.create({
    data: {
      type: ConversationType.GROUP,
      title: "Weekend crew",
      members: {
        create: [
          { userId: alice.id, role: "ADMIN" },
          { userId: bob.id },
          { userId: cara.id },
        ],
      },
      messages: {
        create: {
          senderId: cara.id,
          body: "Group chat is live. Drop photos from Saturday here.",
        },
      },
    },
  });

  await prisma.notification.create({
    data: {
      userId: alice.id,
      actorId: bob.id,
      type: "LIKE",
      entityId: post1.id,
    },
  });

  await prisma.auditLog.create({
    data: {
      actorId: admin.id,
      action: "SEED_PLATFORM",
      entityType: "System",
      entityId: "postrr",
      metadata: { users: 5, posts: 3, conversation: direct.id },
    },
  });

  await prisma.report.create({
    data: {
      reporterId: moderator.id,
      targetType: "POST",
      targetId: post3.id,
      reason: "example",
      details: "Seeded report so the moderation queue is not empty.",
      status: "OPEN",
    },
  });

  console.log("Seeded Postrr demo users: admin, riley, alice, bob, cara");
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
