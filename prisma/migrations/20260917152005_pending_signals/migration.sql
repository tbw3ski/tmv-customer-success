-- Staged signals parsed from the team's deal-closed / placement Slack channel
-- (via Zapier's structured posts there) — reviewed and confirmed by a human
-- before anything is written to Account/Task data. See PendingSignal in schema.prisma.

CREATE TYPE "PendingSignalType" AS ENUM ('NEW_CLIENT', 'PLACEMENT');
CREATE TYPE "PendingSignalStatus" AS ENUM ('PENDING', 'CONFIRMED', 'DISMISSED');

CREATE TABLE "PendingSignal" (
    "id" TEXT NOT NULL,
    "type" "PendingSignalType" NOT NULL,
    "status" "PendingSignalStatus" NOT NULL DEFAULT 'PENDING',
    "rawText" TEXT NOT NULL,
    "parsedData" JSONB NOT NULL,
    "matchedAccountId" TEXT,
    "slackChannelId" TEXT,
    "slackMessageTs" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "resolvedById" TEXT,

    CONSTRAINT "PendingSignal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PendingSignal_slackChannelId_slackMessageTs_key" ON "PendingSignal"("slackChannelId", "slackMessageTs");
CREATE INDEX "PendingSignal_status_createdAt_idx" ON "PendingSignal"("status", "createdAt");

ALTER TABLE "PendingSignal" ADD CONSTRAINT "PendingSignal_matchedAccountId_fkey" FOREIGN KEY ("matchedAccountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PendingSignal" ADD CONSTRAINT "PendingSignal_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
