-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "members" (
    "email" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "added_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "members_pkey" PRIMARY KEY ("email")
);


-- Initial editors and admin (agreed 2026-11-11). Admins manage this list in the app.
INSERT INTO "members" ("email", "role", "added_by", "updated_at") VALUES
  ('sandy@udimpact.ai',  'admin',  'migration', CURRENT_TIMESTAMP),
  ('dinda@udimpact.ai',  'editor', 'migration', CURRENT_TIMESTAMP),
  ('kusuma@udimpact.ai', 'editor', 'migration', CURRENT_TIMESTAMP);
