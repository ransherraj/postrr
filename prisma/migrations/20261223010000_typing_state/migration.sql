CREATE TABLE IF NOT EXISTS "TypingState" (
  "conversationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TypingState_pkey" PRIMARY KEY ("conversationId", "userId")
);
CREATE INDEX IF NOT EXISTS "TypingState_conversationId_expiresAt_idx" ON "TypingState"("conversationId", "expiresAt");
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TypingState_conversationId_fkey') THEN
    ALTER TABLE "TypingState" ADD CONSTRAINT "TypingState_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TypingState_userId_fkey') THEN
    ALTER TABLE "TypingState" ADD CONSTRAINT "TypingState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
