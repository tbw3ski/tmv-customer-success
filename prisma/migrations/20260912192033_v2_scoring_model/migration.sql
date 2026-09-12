-- v2 scoring model: per-segment indicator weights, corrected scoring floor,
-- outcome/automatable/refreshCadence metadata on indicators, source tracking
-- on scores, event-triggered playbook tasks, and derived (not stored)
-- next-action. No real production data exists yet (seed/demo only), so this
-- migration wipes account-scoped data and relies on `npm run db:seed` to
-- repopulate under the new model rather than attempting an in-place rename
-- of segment keys or indicator weights.

-- Wipe data that will be fully repopulated by the seed script, in FK-safe order.
TRUNCATE TABLE
  "IndicatorScore",
  "HealthSnapshot",
  "Task",
  "ActivityEntry",
  "PlaybookTask",
  "Playbook",
  "IndicatorDef",
  "Account",
  "Sponsor",
  "SegmentDef"
CASCADE;

-- Drop the old free-text "next action" fields on Account — next action is
-- now derived from the earliest open Task, not stored.
ALTER TABLE "Account" DROP CONSTRAINT IF EXISTS "Account_nextActionOwnerId_fkey";
ALTER TABLE "Account" DROP COLUMN IF EXISTS "nextAction";
ALTER TABLE "Account" DROP COLUMN IF EXISTS "nextActionOwnerId";
ALTER TABLE "Account" DROP COLUMN IF EXISTS "nextActionDueDate";

-- Outcome enum for the four client-health outcomes indicators are organized around.
CREATE TYPE "Outcome" AS ENUM ('ADOPTED', 'DELIVERED', 'POSITIONED_TO_RENEW', 'REFERENCEABLE');

-- IndicatorDef: drop the single global weight (moves to IndicatorWeight, per segment);
-- add outcome/automatable/refreshCadence metadata.
ALTER TABLE "IndicatorDef" DROP COLUMN IF EXISTS "weight";
ALTER TABLE "IndicatorDef" ADD COLUMN "outcome" "Outcome";
ALTER TABLE "IndicatorDef" ADD COLUMN "automatable" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "IndicatorDef" ADD COLUMN "refreshCadence" TEXT;

-- Per-segment indicator weight.
CREATE TABLE "IndicatorWeight" (
    "id" TEXT NOT NULL,
    "indicatorId" TEXT NOT NULL,
    "segmentKey" TEXT NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,

    CONSTRAINT "IndicatorWeight_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "IndicatorWeight_indicatorId_segmentKey_key" ON "IndicatorWeight"("indicatorId", "segmentKey");

ALTER TABLE "IndicatorWeight" ADD CONSTRAINT "IndicatorWeight_indicatorId_fkey" FOREIGN KEY ("indicatorId") REFERENCES "IndicatorDef"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "IndicatorWeight" ADD CONSTRAINT "IndicatorWeight_segmentKey_fkey" FOREIGN KEY ("segmentKey") REFERENCES "SegmentDef"("key") ON DELETE RESTRICT ON UPDATE CASCADE;

-- IndicatorScore: track which source wrote each grade (manual is just one source among several).
ALTER TABLE "IndicatorScore" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'manual';

-- PlaybookTask: optional event trigger — fires immediately when the named indicator grades Red.
ALTER TABLE "PlaybookTask" ADD COLUMN "triggerIndicatorKey" TEXT;
