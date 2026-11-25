-- AlterTable
ALTER TABLE "ai_usage" ADD COLUMN     "user_email" TEXT;

-- CreateIndex
CREATE INDEX "ai_usage_user_email_at_idx" ON "ai_usage"("user_email", "at");

