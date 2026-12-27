-- AlterTable
ALTER TABLE "sales_contacts" ADD COLUMN     "cal_event_id" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "cal_event_on" TEXT,
ADD COLUMN     "cal_failed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cal_hash" TEXT NOT NULL DEFAULT '';

