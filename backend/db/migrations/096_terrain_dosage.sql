-- Structured dosage corrections, added without changing existing migrations.
-- A legacy text-only dosage proposal remains non-publishable.
BEGIN;
ALTER TABLE jsb_terrain.correction_proposals
 ADD COLUMN before_dosage jsonb,
 ADD COLUMN after_dosage jsonb,
 ADD CONSTRAINT terrain_dosage_bundle_pair CHECK (
  (before_dosage IS NULL AND after_dosage IS NULL) OR
  (field='dosage' AND before_dosage IS NOT NULL AND after_dosage IS NOT NULL
   AND jsonb_typeof(before_dosage)='object' AND jsonb_typeof(after_dosage)='object'
   AND octet_length(before_dosage::text)<=300 AND octet_length(after_dosage::text)<=300)
 );
COMMIT;
