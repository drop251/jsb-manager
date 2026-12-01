-- Structured exercise observations, never a private session export.
-- Not exposed by HTTP until permissions, retention and privacy review pass.
BEGIN;
CREATE SCHEMA jsb_terrain;
REVOKE ALL ON SCHEMA jsb_terrain FROM PUBLIC;
CREATE TABLE jsb_terrain.reports (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 owner_id text NOT NULL REFERENCES jsb_auth.accounts(id) ON DELETE CASCADE,
 submission_id uuid NOT NULL,
 discipline text NOT NULL CHECK (discipline='taiso'),
 catalogue_version text NOT NULL,
 reference text NOT NULL CHECK (reference ~ '^JSB-TAISO-[A-Z0-9][A-Z0-9_-]{0,59}$'),
 subgroup text NOT NULL CHECK (subgroup IN ('gym-douce','training')),
 level text NOT NULL CHECK (level IN ('beginner','intermediate','expert','mixed','unknown')),
 participants integer NOT NULL CHECK (participants BETWEEN 1 AND 1000),
 successful integer CHECK (successful BETWEEN 0 AND participants),
 sets integer NOT NULL CHECK (sets BETWEEN 1 AND 100),
 effort_seconds integer CHECK (effort_seconds BETWEEN 1 AND 7200),
 repetitions integer CHECK (repetitions BETWEEN 1 AND 10000),
 quality text NOT NULL CHECK (quality IN ('good','acceptable','insufficient','not-assessed')),
 difficulty text NOT NULL CHECK (difficulty IN ('easy','adapted','hard','not-assessed')),
 safety text NOT NULL CHECK (safety IN ('no-signal','adaptation-needed','interrupted','not-assessed')),
 suggestion text NOT NULL CHECK (suggestion IN ('none','dosage','easier-variant','harder-variant','instruction','equipment','accessibility','safety','other')),
 created_at bigint NOT NULL CHECK (created_at>=0),
 CHECK (effort_seconds IS NOT NULL OR repetitions IS NOT NULL),
 UNIQUE(owner_id,submission_id),
 FOREIGN KEY(discipline,catalogue_version,reference) REFERENCES jsb_catalogue.exercises(discipline,version,reference)
);
CREATE INDEX terrain_reports_review ON jsb_terrain.reports(safety,id DESC);
CREATE INDEX terrain_reports_owner_window ON jsb_terrain.reports(owner_id,created_at);
-- Deliberately excludes technical ownership, submission identifiers and timestamps.
-- Small groups: suppress subgroup, level, exact counts, dosage and performance;
-- an exercise-level safety signal is still visible for review.
CREATE VIEW jsb_terrain.admin_review AS
 SELECT id,discipline,catalogue_version AS version,reference,
 CASE WHEN participants>=5 THEN subgroup END AS subgroup,
 CASE WHEN participants>=5 THEN level END AS level,
 CASE WHEN participants>=5 THEN participants END AS participants,
 CASE WHEN participants>=5 THEN successful END AS successful,
 CASE WHEN participants>=5 THEN sets END AS sets,
 CASE WHEN participants>=5 THEN effort_seconds END AS effort_seconds,
 CASE WHEN participants>=5 THEN repetitions END AS repetitions,
 CASE WHEN participants>=5 THEN quality END AS quality,
 CASE WHEN participants>=5 THEN difficulty END AS difficulty,
 safety,suggestion
 FROM jsb_terrain.reports;
REVOKE ALL ON ALL TABLES IN SCHEMA jsb_terrain FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA jsb_terrain FROM PUBLIC;
COMMIT;
