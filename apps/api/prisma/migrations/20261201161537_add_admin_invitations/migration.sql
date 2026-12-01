-- CreateTable
CREATE TABLE "AdminInvitation" (
    "id" UUID NOT NULL,
    "hotelId" UUID NOT NULL,
    "email" VARCHAR(320) NOT NULL,
    "tokenHash" VARCHAR(64) NOT NULL,
    "invitedBy" UUID NOT NULL,
    "targetUserId" UUID,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "acceptedAt" TIMESTAMPTZ(3),
    "acceptedBy" UUID,
    "revokedAt" TIMESTAMPTZ(3),
    "revokedBy" UUID,
    "revokeReason" VARCHAR(1000),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdminInvitation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AdminInvitation_tokenHash_key" ON "AdminInvitation"("tokenHash");

-- CreateIndex
CREATE INDEX "AdminInvitation_hotelId_createdAt_id_idx" ON "AdminInvitation"("hotelId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "AdminInvitation_email_idx" ON "AdminInvitation"("email");

-- AddForeignKey
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_hotelId_fkey" FOREIGN KEY ("hotelId") REFERENCES "Hotel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminInvitation" ADD CONSTRAINT "AdminInvitation_invitedBy_fkey" FOREIGN KEY ("invitedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Prevent duplicate user emails differing only by capitalization.
CREATE UNIQUE INDEX "User_email_lower_key"
ON "User" (lower("email"));

-- Allow only one unaccepted, unrevoked invitation
-- per hotel and email, regardless of capitalization.
CREATE UNIQUE INDEX "AdminInvitation_pending_email_key"
ON "AdminInvitation" ("hotelId", "email")
WHERE "acceptedAt" IS NULL AND "revokedAt" IS NULL;

-- An invitation cannot be both accepted and revoked.
ALTER TABLE "AdminInvitation"
ADD CONSTRAINT "AdminInvitation_not_accepted_and_revoked"
CHECK (
  NOT (
    "acceptedAt" IS NOT NULL
    AND "revokedAt" IS NOT NULL
  )
);
