-- DropIndex
DROP INDEX "HotelMembership_userId_idx";

-- AlterTable
ALTER TABLE "HotelMembership" ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- CreateIndex
CREATE INDEX "HotelMembership_userId_hotelId_createdAt_id_idx" ON "HotelMembership"("userId", "hotelId", "createdAt", "id");
