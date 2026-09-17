-- v3: Contacts, computed lifecycle stage, expansion pipeline, and the
-- Slack action-loop fields. Additive/renaming only — no data wipe needed
-- this time, except removing the champion-departure indicator, which is
-- being replaced by a real Contact-driven trigger.

-- PlaybookTask: generalize the trigger column from "an indicator key" to
-- "any named trigger key" (indicator key OR a system event like CHAMPION_DEPARTED).
ALTER TABLE "PlaybookTask" RENAME COLUMN "triggerIndicatorKey" TO "triggerKey";
UPDATE "PlaybookTask" SET "triggerKey" = 'CHAMPION_DEPARTED' WHERE "triggerKey" = 'CHAMPION_DEPARTURE_TRIGGER';
ALTER TABLE "PlaybookTask" ADD COLUMN "requiresOutreachDraft" BOOLEAN NOT NULL DEFAULT false;

-- Remove the champion-departure indicator — it was a workaround for not having
-- real contacts; the seeded PlaybookTask above now triggers on the literal
-- "CHAMPION_DEPARTED" event instead of an indicator grade.
DELETE FROM "IndicatorScore" WHERE "indicatorId" IN (SELECT "id" FROM "IndicatorDef" WHERE "key" = 'CHAMPION_DEPARTURE_TRIGGER');
DELETE FROM "IndicatorWeight" WHERE "indicatorId" IN (SELECT "id" FROM "IndicatorDef" WHERE "key" = 'CHAMPION_DEPARTURE_TRIGGER');
DELETE FROM "IndicatorDef" WHERE "key" = 'CHAMPION_DEPARTURE_TRIGGER';

-- Account: the one lightweight delivery-activity fact this app tracks (see schema comment).
ALTER TABLE "Account" ADD COLUMN "activeSearches" INTEGER NOT NULL DEFAULT 0;

-- Playbook: third optional OR-matched dimension alongside segment/tier.
ALTER TABLE "Playbook" ADD COLUMN "lifecycleStage" TEXT;

-- User: resolved Slack user id for DM nudges.
ALTER TABLE "User" ADD COLUMN "slackUserId" TEXT;

-- Task: drafted content + Slack thread correlation for the bidirectional action loop.
ALTER TABLE "Task" ADD COLUMN "draftContent" TEXT;
ALTER TABLE "Task" ADD COLUMN "nudgeSentAt" TIMESTAMP(3);
ALTER TABLE "Task" ADD COLUMN "slackChannelId" TEXT;
ALTER TABLE "Task" ADD COLUMN "slackMessageTs" TEXT;

-- Contact
CREATE TYPE "ContactRoleType" AS ENUM ('CHAMPION', 'ECONOMIC_BUYER', 'HIRING_MANAGER', 'OTHER');

CREATE TABLE "Contact" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "roleType" "ContactRoleType" NOT NULL DEFAULT 'OTHER',
    "email" TEXT,
    "phone" TEXT,
    "departed" BOOLEAN NOT NULL DEFAULT false,
    "departedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Contact_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Contact_accountId_idx" ON "Contact"("accountId");

ALTER TABLE "Contact" ADD CONSTRAINT "Contact_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ExpansionOpportunity
CREATE TYPE "ExpansionLikelihood" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "ExpansionStatus" AS ENUM ('OPEN', 'WON', 'LOST');

CREATE TABLE "ExpansionOpportunity" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "expectedRole" TEXT,
    "expectedTiming" TEXT,
    "likelihood" "ExpansionLikelihood" NOT NULL DEFAULT 'MEDIUM',
    "status" "ExpansionStatus" NOT NULL DEFAULT 'OPEN',
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),

    CONSTRAINT "ExpansionOpportunity_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ExpansionOpportunity_accountId_status_idx" ON "ExpansionOpportunity"("accountId", "status");

ALTER TABLE "ExpansionOpportunity" ADD CONSTRAINT "ExpansionOpportunity_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExpansionOpportunity" ADD CONSTRAINT "ExpansionOpportunity_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
