-- Core loop: three named roles per account (originator = existing Account.owner,
-- plus sales rep + client partner, who get pinged in Slack) and a manual
-- active/dormant/lost/review status, independent of the computed health tier.
-- See README "Core loop" and src/lib/schema.prisma doc comments.

CREATE TYPE "CoreStatus" AS ENUM ('ACTIVE', 'DORMANT', 'LOST', 'REVIEW');
CREATE TYPE "NudgeResponseType" AS ENUM ('DONE', 'SNOOZED', 'OTHER');

-- Standing per-person Slack channel (app bot + Bray + that person), reused
-- across every client they touch. Nullable: set by hand once a person's
-- channel exists (see README "Slack setup").
ALTER TABLE "User" ADD COLUMN "personChannelId" TEXT;

ALTER TABLE "Account" ADD COLUMN "salesRepId" TEXT;
ALTER TABLE "Account" ADD COLUMN "clientPartnerId" TEXT;
ALTER TABLE "Account" ADD COLUMN "status" "CoreStatus" NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "Account" ADD CONSTRAINT "Account_salesRepId_fkey" FOREIGN KEY ("salesRepId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Account" ADD CONSTRAINT "Account_clientPartnerId_fkey" FOREIGN KEY ("clientPartnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Nudge response capture, distinct from the TaskStatus/dueDate mutations
-- Done/Snooze already perform — a record of *how* a nudge was resolved,
-- including the "Other" free-text path, which neither existing field captures.
ALTER TABLE "Task" ADD COLUMN "responseType" "NudgeResponseType";
ALTER TABLE "Task" ADD COLUMN "responseNote" TEXT;
ALTER TABLE "Task" ADD COLUMN "respondedById" TEXT;
ALTER TABLE "Task" ADD COLUMN "respondedAt" TIMESTAMP(3);

ALTER TABLE "Task" ADD CONSTRAINT "Task_respondedById_fkey" FOREIGN KEY ("respondedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Task_slackChannelId_nudgeSentAt_idx" ON "Task"("slackChannelId", "nudgeSentAt");
