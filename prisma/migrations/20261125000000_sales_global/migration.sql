-- AlterTable
ALTER TABLE "sales_deals" ADD COLUMN     "budget_krw" DOUBLE PRECISION,
ADD COLUMN     "budget_local" DOUBLE PRECISION,
ADD COLUMN     "client_type" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "contact_dept" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "country" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "creator_cell" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "creator_name" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "end_on" TEXT,
ADD COLUMN     "follow_up_on" TEXT,
ADD COLUMN     "lead_channel" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "lead_created_on" TEXT,
ADD COLUMN     "peak_rank" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "project_name" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "referral_source" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "slack_link" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "win_rate" INTEGER;

-- Highest stage each existing deal reached, from its status now and its history
-- (lib/sales/deals.ts stageRank: contacted 1, meeting 2, proposal 3, won 4).
UPDATE "sales_deals" d SET "peak_rank" = GREATEST(
  CASE d."status_id" WHEN 'contacted' THEN 1 WHEN 'meeting' THEN 2 WHEN 'proposal' THEN 3 WHEN 'won' THEN 4 ELSE 0 END,
  COALESCE((SELECT MAX(CASE e."to_status" WHEN 'contacted' THEN 1 WHEN 'meeting' THEN 2 WHEN 'proposal' THEN 3 WHEN 'won' THEN 4 ELSE 0 END)
            FROM "sales_events" e WHERE e."deal_id" = d."id"), 0));
