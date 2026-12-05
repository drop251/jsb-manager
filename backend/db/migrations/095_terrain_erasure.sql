-- Minimal replay prevention for a reviewed individual erasure.
-- A tombstone is pseudonymous personal data, not anonymous data.
-- No automated erasure or retention schedule is enabled by this migration.
BEGIN;
CREATE TABLE jsb_terrain.erased_submissions (
 owner_id text NOT NULL REFERENCES jsb_auth.accounts(id) ON DELETE CASCADE,
 submission_id uuid NOT NULL,
 erased_at bigint NOT NULL CHECK (erased_at>=0),
 PRIMARY KEY(owner_id,submission_id)
);
REVOKE ALL ON jsb_terrain.erased_submissions FROM PUBLIC;
COMMIT;
