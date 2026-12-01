-- Append-only administrative reassessments; never clear a safety hold.
BEGIN;
CREATE TABLE jsb_terrain.safety_reassessments (
 id uuid PRIMARY KEY,
 discipline text NOT NULL CHECK(discipline='taiso'),
 catalogue_version text NOT NULL,
 reference text NOT NULL,
 hold_revision integer NOT NULL CHECK(hold_revision>0),
 base_version text NOT NULL,
 generation bigint NOT NULL CHECK(generation>0),
 target_version text NOT NULL CHECK(target_version<>base_version),
 candidate_hash text NOT NULL CHECK(candidate_hash ~ '^[a-f0-9]{64}$'),
 proposal_ids uuid[] NOT NULL CHECK(cardinality(proposal_ids) BETWEEN 1 AND 100),
 dossier jsonb NOT NULL CHECK(jsonb_typeof(dossier)='object' AND octet_length(dossier::text)<=64000 AND
  dossier->>'schema'='JSB-SAFETY-REASSESSMENT-1' AND dossier->'scientificValidation'='false'::jsonb AND
  dossier->'clearanceAuthorized'='false'::jsonb AND dossier->'publishable'='false'::jsonb),
 actor_id text NOT NULL CHECK(actor_id ~ '^[a-f0-9]{32}$'),
 created_at bigint NOT NULL CHECK(created_at>=0),
 FOREIGN KEY(discipline,catalogue_version,reference)
  REFERENCES jsb_terrain.safety_holds(discipline,catalogue_version,reference),
 FOREIGN KEY(discipline,base_version) REFERENCES jsb_catalogue.releases(discipline,version)
);
CREATE INDEX terrain_reassessment_history ON jsb_terrain.safety_reassessments(discipline,catalogue_version,reference,created_at DESC,id);
REVOKE ALL ON jsb_terrain.safety_reassessments FROM PUBLIC;
COMMIT;
