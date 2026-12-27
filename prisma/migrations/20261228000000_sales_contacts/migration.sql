-- CreateTable
CREATE TABLE "sales_contacts" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "org" TEXT NOT NULL DEFAULT '',
    "role" TEXT NOT NULL DEFAULT '',
    "dept" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "wa" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL,
    "owner_email" TEXT NOT NULL DEFAULT '',
    "follow_up_on" TEXT,
    "archived_at" TIMESTAMP(3),
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_contact_notes" (
    "id" TEXT NOT NULL,
    "contact_id" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "next_on" TEXT,
    "by" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_contact_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_contacts_archived_at_follow_up_on_idx" ON "sales_contacts"("archived_at", "follow_up_on");

-- CreateIndex
CREATE INDEX "sales_contacts_owner_email_idx" ON "sales_contacts"("owner_email");

-- CreateIndex
CREATE INDEX "sales_contact_notes_contact_id_at_idx" ON "sales_contact_notes"("contact_id", "at");

-- AddForeignKey
ALTER TABLE "sales_contact_notes" ADD CONSTRAINT "sales_contact_notes_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "sales_contacts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

