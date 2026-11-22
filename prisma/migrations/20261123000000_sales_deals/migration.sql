-- CreateTable
CREATE TABLE "sales_deals" (
    "id" TEXT NOT NULL,
    "pipeline" TEXT NOT NULL,
    "org" TEXT NOT NULL,
    "segment" TEXT NOT NULL DEFAULT '',
    "status_id" TEXT NOT NULL,
    "pic_name" TEXT NOT NULL DEFAULT '',
    "pic_email" TEXT NOT NULL DEFAULT '',
    "contact_name" TEXT NOT NULL DEFAULT '',
    "contact_role" TEXT NOT NULL DEFAULT '',
    "contact_email" TEXT NOT NULL DEFAULT '',
    "contact_wa" TEXT NOT NULL DEFAULT '',
    "details" JSONB NOT NULL DEFAULT '{}',
    "links" JSONB NOT NULL DEFAULT '[]',
    "grant_amount" DOUBLE PRECISION,
    "grant_currency" TEXT NOT NULL DEFAULT '',
    "source_row" INTEGER,
    "completeness" INTEGER NOT NULL DEFAULT 0,
    "fill_tier" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMP(3),
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_deals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_events" (
    "id" TEXT NOT NULL,
    "deal_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT,
    "fields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "by" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_imports" (
    "id" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "applied_at" TIMESTAMP(3),
    "applied_by" TEXT,
    "deal_count" INTEGER,

    CONSTRAINT "sales_imports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_deals_pipeline_archived_at_idx" ON "sales_deals"("pipeline", "archived_at");

-- CreateIndex
CREATE INDEX "sales_events_deal_id_idx" ON "sales_events"("deal_id");

-- CreateIndex
CREATE INDEX "sales_events_at_idx" ON "sales_events"("at");

-- AddForeignKey
ALTER TABLE "sales_events" ADD CONSTRAINT "sales_events_deal_id_fkey" FOREIGN KEY ("deal_id") REFERENCES "sales_deals"("id") ON DELETE CASCADE ON UPDATE CASCADE;
