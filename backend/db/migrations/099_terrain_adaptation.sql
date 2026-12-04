-- Independent coach assessment; never infer suitability from difficulty.
BEGIN;
ALTER TABLE jsb_terrain.reports ADD COLUMN suitability text NOT NULL DEFAULT 'not-assessed' CHECK (suitability IN ('yes','partial','no','not-assessed'));
-- Append only; preserve existing projection and small-group suppression.
CREATE OR REPLACE VIEW jsb_terrain.admin_review AS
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
 safety,suggestion,
 CASE WHEN participants>=5 THEN suitability END AS suitability
 FROM jsb_terrain.reports;
REVOKE ALL ON jsb_terrain.admin_review FROM PUBLIC;
COMMIT;
