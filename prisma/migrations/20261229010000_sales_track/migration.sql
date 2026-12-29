-- Sales or Non-Sales, chosen by hand; '' = by the rule in lib/sales/track.ts. Adds one column, changes no data.
ALTER TABLE "sales_deals" ADD COLUMN "track" TEXT NOT NULL DEFAULT '';
