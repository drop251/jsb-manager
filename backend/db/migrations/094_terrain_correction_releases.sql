-- Atomic link from an actually published corrected release to its approvals.
-- No coach identifiers or private session content.
BEGIN;
CREATE TABLE jsb_terrain.correction_release_items (
 discipline text NOT NULL CHECK (discipline='taiso'),
 version text NOT NULL,
 proposal_id uuid NOT NULL REFERENCES jsb_terrain.correction_decisions(proposal_id),
 PRIMARY KEY(discipline,version,proposal_id),
 FOREIGN KEY(discipline,version) REFERENCES jsb_catalogue.publications(discipline,version)
);
REVOKE ALL ON jsb_terrain.correction_release_items FROM PUBLIC;
COMMIT;
