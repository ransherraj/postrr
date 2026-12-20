-- AlterEnum
ALTER TYPE "MediaType" ADD VALUE IF NOT EXISTS 'DOCUMENT';

-- CreateEnum
CREATE TYPE "PostKind" AS ENUM ('POST', 'PHOTO', 'REEL', 'STORY', 'JOB', 'FILE');
CREATE TYPE "MessagePolicy" AS ENUM ('EVERYONE', 'FOLLOWERS', 'NOBODY');

-- AlterTable User
ALTER TABLE "User"
  ADD COLUMN "isPrivate" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "allowMessagesFrom" "MessagePolicy" NOT NULL DEFAULT 'EVERYONE',
  ADD COLUMN "showActivityStatus" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "notifyLikes" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "notifyComments" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "notifyFollows" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "notifyMessages" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "theme" VARCHAR(16) NOT NULL DEFAULT 'dark';

-- AlterTable Post
ALTER TABLE "Post"
  ADD COLUMN "kind" "PostKind" NOT NULL DEFAULT 'POST',
  ADD COLUMN "fileName" VARCHAR(180),
  ADD COLUMN "views" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "expiresAt" TIMESTAMP(3);

-- AlterTable Upload
ALTER TABLE "Upload"
  ADD COLUMN "fileName" VARCHAR(180);

-- CreateTable Restrict
CREATE TABLE "Restrict" (
  "restricterId" TEXT NOT NULL,
  "restrictedId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Restrict_pkey" PRIMARY KEY ("restricterId", "restrictedId")
);

-- CreateIndex
CREATE INDEX "Post_kind_status_createdAt_idx" ON "Post"("kind", "status", "createdAt" DESC);
CREATE INDEX "Post_expiresAt_idx" ON "Post"("expiresAt");
CREATE INDEX "Restrict_restrictedId_idx" ON "Restrict"("restrictedId");

-- AddForeignKey
ALTER TABLE "Restrict" ADD CONSTRAINT "Restrict_restricterId_fkey" FOREIGN KEY ("restricterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Restrict" ADD CONSTRAINT "Restrict_restrictedId_fkey" FOREIGN KEY ("restrictedId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
