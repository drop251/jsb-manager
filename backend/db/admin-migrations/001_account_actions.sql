-- Additive, transactional audit of administrative account state changes.
-- No seed, no deletion of practice data, no permissions granted to PUBLIC.
BEGIN;
CREATE TABLE jsb_auth.admin_account_actions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id text NOT NULL CHECK(actor_id ~ '^[a-f0-9]{32}$'),
 target_id text NOT NULL CHECK(target_id ~ '^[a-f0-9]{32}$'),
 action text NOT NULL CHECK(action IN ('suspend','reactivate','revoke')),
 previous_status text NOT NULL CHECK(previous_status IN ('active','suspended')),
 next_status text NOT NULL CHECK(next_status IN ('active','suspended')),
 expected_version bigint NOT NULL CHECK(expected_version>0),
 new_version bigint NOT NULL CHECK(new_version=expected_version+1),
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),
 occurred_at bigint NOT NULL CHECK(occurred_at>=0),
 revoked_sessions integer NOT NULL CHECK(revoked_sessions>=0),
 CHECK(actor_id<>target_id),
 CHECK((action='suspend' AND previous_status='active' AND next_status='suspended') OR
 (action='reactivate' AND previous_status='suspended' AND next_status='active') OR
 (action='revoke' AND previous_status='active' AND next_status='active')),
 UNIQUE(target_id,new_version)
);
CREATE INDEX admin_account_actions_recent ON jsb_auth.admin_account_actions(occurred_at DESC,id DESC);
REVOKE ALL ON jsb_auth.admin_account_actions FROM PUBLIC;
REVOKE ALL ON SEQUENCE jsb_auth.admin_account_actions_id_seq FROM PUBLIC;
COMMIT;
