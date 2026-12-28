-- AlterTable
ALTER TABLE "sales_deals" ADD COLUMN     "audience" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "budget_range" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "cal_event_id" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "cal_event_on" TEXT,
ADD COLUMN     "cal_failed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cal_hash" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "close_on" TEXT,
ADD COLUMN     "drop_reason" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "duration" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "hq_base" JSONB,
ADD COLUMN     "industry" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "krw_rate" DOUBLE PRECISION,
ADD COLUMN     "lead_type" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "payment" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "payment_proof" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "pillar" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "pool_base" JSONB,
ADD COLUMN     "program" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "scope" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "sales_updates" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "on_day" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT '',
    "text" TEXT NOT NULL,
    "next_step" TEXT NOT NULL DEFAULT '',
    "next_on" TEXT,
    "win_rate" INTEGER,
    "by" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_updates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_snapshots" (
    "day" TEXT NOT NULL,
    "potential_krw" DOUBLE PRECISION NOT NULL,
    "total_krw" DOUBLE PRECISION NOT NULL,
    "active" INTEGER NOT NULL,
    "with_budget" INTEGER NOT NULL,
    "with_win_rate" INTEGER NOT NULL,
    "taken_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_snapshots_pkey" PRIMARY KEY ("day")
);

-- CreateTable
CREATE TABLE "sales_reminders" (
    "id" TEXT NOT NULL,
    "sent_at" TIMESTAMP(3),
    "error" TEXT NOT NULL DEFAULT '',
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_updates_deal_id_at_idx" ON "sales_updates"("deal_id", "at");

-- AddForeignKey
ALTER TABLE "sales_updates" ADD CONSTRAINT "sales_updates_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "sales_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

