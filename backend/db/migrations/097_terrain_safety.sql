-- Persistent precautionary safety holds, independent of personal report ownership.
-- No coach identifier, submission identifier, attendance, or private session.
-- This is a conservative safety ledger, not proof of anonymisation or a release authorization.
BEGIN;
CREATE TABLE jsb_terrain.safety_holds (
 discipline text NOT NULL CHECK(discipline='taiso'),
 catalogue_version text NOT NULL,
 reference text NOT NULL,
 revision integer NOT NULL CHECK(revision>0),
 PRIMARY KEY(discipline,catalogue_version,reference),
 FOREIGN KEY(discipline,catalogue_version,reference)
  REFERENCES jsb_catalogue.exercises(discipline,version,reference)
);
CREATE INDEX terrain_safety_reference ON jsb_terrain.safety_holds(discipline,reference);
INSERT INTO jsb_terrain.safety_holds(discipline,catalogue_version,reference,revision)
 SELECT discipline,catalogue_version,reference,count(*)::integer FROM jsb_terrain.reports
 WHERE safety='interrupted' GROUP BY discipline,catalogue_version,reference;
-- An administrative review documents the reason for maintaining a hold.
-- Clearing a hold requires a separate, not-yet-authorized protocol.
CREATE TABLE jsb_terrain.safety_reviews (
 discipline text NOT NULL,
 catalogue_version text NOT NULL,
 reference text NOT NULL,
 hold_revision integer NOT NULL CHECK(hold_revision>0),
 actor_id text NOT NULL CHECK(actor_id ~ '^[a-f0-9]{32}$'),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 1000),
 reviewed_at bigint NOT NULL CHECK(reviewed_at>=0),
 PRIMARY KEY(discipline,catalogue_version,reference,hold_revision),
 FOREIGN KEY(discipline,catalogue_version,reference)
  REFERENCES jsb_terrain.safety_holds(discipline,catalogue_version,reference)
);
REVOKE ALL ON jsb_terrain.safety_holds,jsb_terrain.safety_reviews FROM PUBLIC;
COMMIT;
