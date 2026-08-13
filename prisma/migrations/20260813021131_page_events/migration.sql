-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('PAGE_VIEW', 'SERVICE_VIEW', 'BOOKING_STARTED', 'BOOKING_CREATED', 'BOOKING_CANCELLED', 'BOOKING_RESCHEDULED', 'DEPOSIT_CLAIMED');

-- CreateTable
CREATE TABLE "PageEvent" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shopId" TEXT NOT NULL,
    "type" "EventType" NOT NULL,
    "pageId" TEXT,
    "serviceId" TEXT,
    "bookingId" TEXT,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "referrer" TEXT,
    "visitorHash" TEXT,

    CONSTRAINT "PageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PageEvent_shopId_type_createdAt_idx" ON "PageEvent"("shopId", "type", "createdAt");

-- CreateIndex
CREATE INDEX "PageEvent_shopId_createdAt_idx" ON "PageEvent"("shopId", "createdAt");

-- AddForeignKey
ALTER TABLE "PageEvent" ADD CONSTRAINT "PageEvent_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
