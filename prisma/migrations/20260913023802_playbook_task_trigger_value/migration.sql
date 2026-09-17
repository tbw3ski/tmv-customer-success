-- Lets a PlaybookTask's triggerKey (when it's an indicator key) fire on any grade,
-- not just Red — needed for expansion-style triggers (e.g. a Green expansion signal).
ALTER TABLE "PlaybookTask" ADD COLUMN "triggerValue" "ScoreValue" NOT NULL DEFAULT 'RED';
