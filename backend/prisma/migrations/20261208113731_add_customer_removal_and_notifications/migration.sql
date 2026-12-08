-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('NEW_CUSTOMER_ENQUIRY', 'REPEAT_CUSTOMER_ENQUIRY', 'RETURNING_CUSTOMER', 'SALES_STATUS_UPDATED', 'FOLLOW_UP_ADDED', 'LEAD_ASSIGNED', 'LEAD_REASSIGNED', 'LEAD_UNASSIGNED', 'CUSTOMER_REMOVED');

-- AlterTable
ALTER TABLE "leads" ADD COLUMN     "deleted_at" TIMESTAMP(3),
ADD COLUMN     "deleted_by_id" INTEGER,
ADD COLUMN     "last_enquiry_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "last_removed_at" TIMESTAMP(3),
ADD COLUMN     "restored_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "notifications" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "lead_id" INTEGER,
    "enquiry_id" INTEGER,
    "event_key" TEXT,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notifications_user_id_lead_id_is_read_idx" ON "notifications"("user_id", "lead_id", "is_read");

-- CreateIndex
CREATE INDEX "notifications_lead_id_idx" ON "notifications"("lead_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_event_key_key" ON "notifications"("user_id", "event_key");

-- CreateIndex
CREATE INDEX "leads_deleted_at_last_enquiry_at_id_idx" ON "leads"("deleted_at", "last_enquiry_at" DESC, "id" DESC);

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_enquiry_id_fkey" FOREIGN KEY ("enquiry_id") REFERENCES "enquiries"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill last_enquiry_at from existing enquiry timestamps safely
UPDATE "leads" l
SET "last_enquiry_at" = COALESCE(
  (SELECT MAX(e."created_at") FROM "enquiries" e WHERE e."lead_id" = l."id"),
  l."created_at"
);
