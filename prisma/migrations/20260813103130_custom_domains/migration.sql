-- CreateEnum
CREATE TYPE "DomainStatus" AS ENUM ('PENDING_PAYMENT', 'REGISTERING', 'ACTIVE', 'FAILED');

-- CreateEnum
CREATE TYPE "DomainCheckoutStatus" AS ENUM ('CREATED', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "DomainRegistrationStatus" AS ENUM ('PENDING', 'REGISTERED', 'FAILED');

-- CreateTable
CREATE TABLE "RegistrarProfile" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "shopId" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "organizationName" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address1" TEXT NOT NULL,
    "address2" TEXT,
    "city" TEXT NOT NULL,
    "stateOrProvince" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "countryCode" TEXT NOT NULL,

    CONSTRAINT "RegistrarProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CustomDomain" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "shopId" TEXT NOT NULL,
    "pageId" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "hostname" TEXT NOT NULL,
    "status" "DomainStatus" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "registrar" TEXT NOT NULL DEFAULT 'OPENSRS',
    "registrationExpiresAt" TIMESTAMP(3),
    "cloudflareZoneId" TEXT,
    "cloudflareRecordId" TEXT,
    "lastError" TEXT,

    CONSTRAINT "CustomDomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DomainPurchase" (
    "id" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "shopId" TEXT NOT NULL,
    "buyerUserId" TEXT,
    "pageId" TEXT,
    "hostname" TEXT NOT NULL,
    "registrationYears" INTEGER NOT NULL DEFAULT 1,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "quotedSubtotalCents" INTEGER NOT NULL,
    "quotedIcannFeeCents" INTEGER NOT NULL,
    "markupCents" INTEGER NOT NULL DEFAULT 0,
    "quotedTotalCents" INTEGER NOT NULL,
    "checkoutStatus" "DomainCheckoutStatus" NOT NULL DEFAULT 'CREATED',
    "registrationStatus" "DomainRegistrationStatus" NOT NULL DEFAULT 'PENDING',
    "stripeCheckoutSessionId" TEXT,
    "stripePaymentIntentId" TEXT,
    "registrar" TEXT NOT NULL DEFAULT 'OPENSRS',
    "registrarReference" TEXT,
    "registrationExpiresAt" TIMESTAMP(3),
    "customDomainId" TEXT,
    "lastError" TEXT,

    CONSTRAINT "DomainPurchase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebhookEvent" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebhookEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RegistrarProfile_shopId_key" ON "RegistrarProfile"("shopId");

-- CreateIndex
CREATE UNIQUE INDEX "CustomDomain_hostname_key" ON "CustomDomain"("hostname");

-- CreateIndex
CREATE INDEX "CustomDomain_shopId_idx" ON "CustomDomain"("shopId");

-- CreateIndex
CREATE INDEX "CustomDomain_pageId_idx" ON "CustomDomain"("pageId");

-- CreateIndex
CREATE UNIQUE INDEX "DomainPurchase_stripeCheckoutSessionId_key" ON "DomainPurchase"("stripeCheckoutSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "DomainPurchase_customDomainId_key" ON "DomainPurchase"("customDomainId");

-- CreateIndex
CREATE INDEX "DomainPurchase_shopId_createdAt_idx" ON "DomainPurchase"("shopId", "createdAt");

-- AddForeignKey
ALTER TABLE "RegistrarProfile" ADD CONSTRAINT "RegistrarProfile_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomDomain" ADD CONSTRAINT "CustomDomain_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CustomDomain" ADD CONSTRAINT "CustomDomain_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DomainPurchase" ADD CONSTRAINT "DomainPurchase_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DomainPurchase" ADD CONSTRAINT "DomainPurchase_buyerUserId_fkey" FOREIGN KEY ("buyerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DomainPurchase" ADD CONSTRAINT "DomainPurchase_pageId_fkey" FOREIGN KEY ("pageId") REFERENCES "Page"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DomainPurchase" ADD CONSTRAINT "DomainPurchase_customDomainId_fkey" FOREIGN KEY ("customDomainId") REFERENCES "CustomDomain"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A page has at most one canonical hostname. Partial rather than a plain
-- unique index, because a page may legitimately answer on several hostnames
-- (apex and www) while only one of them is the address we print and link to.
-- Prisma's schema language cannot express a WHERE clause on an index, so this
-- is added by hand and must be carried forward if the table is ever rebuilt.
CREATE UNIQUE INDEX "CustomDomain_pageId_primary_key"
    ON "CustomDomain"("pageId")
    WHERE "isPrimary";
