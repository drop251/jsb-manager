-- Append-only pedagogical correction proposals and decisions.
-- Approval means approval of a proposal for a future release, never scientific
-- certification or publication. No foreign key to private practice or reports.
BEGIN;
CREATE TABLE jsb_terrain.correction_proposals (
 id uuid PRIMARY KEY,
 discipline text NOT NULL CHECK (discipline='taiso'),
 catalogue_version text NOT NULL,
 reference text NOT NULL,
 base_hash text NOT NULL CHECK (base_hash ~ '^[a-f0-9]{64}$'),
 field text NOT NULL CHECK (field IN ('executionDescription','safety','dosage','successCriteria','easier','harder','accessibility','restrictions','objective')),
 before_value text CHECK (before_value IS NULL OR length(before_value)<=1800),
 after_value text NOT NULL CHECK (length(btrim(after_value)) BETWEEN 1 AND 1800),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
 evidence jsonb NOT NULL CHECK (jsonb_typeof(evidence)='array' AND jsonb_array_length(evidence)<=9 AND octet_length(evidence::text)<=20000),
 actor_id text NOT NULL CHECK (actor_id ~ '^[a-f0-9]{32}$'),
 created_at bigint NOT NULL CHECK (created_at>=0),
 CHECK (before_value IS DISTINCT FROM after_value),
 FOREIGN KEY(discipline,catalogue_version,reference) REFERENCES jsb_catalogue.exercises(discipline,version,reference)
);
CREATE INDEX correction_proposals_exercise ON jsb_terrain.correction_proposals(discipline,catalogue_version,reference,created_at DESC);
CREATE TABLE jsb_terrain.correction_decisions (
 proposal_id uuid PRIMARY KEY REFERENCES jsb_terrain.correction_proposals(id),
 decision text NOT NULL CHECK (decision IN ('approve-for-review','reject')),
 reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 1000),
 actor_id text NOT NULL CHECK (actor_id ~ '^[a-f0-9]{32}$'),
 decided_at bigint NOT NULL CHECK (decided_at>=0)
);
REVOKE ALL ON jsb_terrain.correction_proposals,jsb_terrain.correction_decisions FROM PUBLIC;
COMMIT;
