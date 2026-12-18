\set ON_ERROR_STOP on
\getenv admin_password PROOF_ADMIN_PASSWORD
\getenv auth_password PROOF_AUTH_PASSWORD
\getenv rest_password PROOF_REST_PASSWORD
\getenv storage_password PROOF_STORAGE_PASSWORD
SELECT :'project' || '_sql' AS admin,
       :'project' || '_auth' AS auth,
       :'project' || '_rest' AS rest,
       :'project' || '_storage' AS storage,
       :'project' || '_anonymous' AS anon,
       :'project' || '_user' AS app_user,
       :'project' || '_objects' AS storage_service \gset

BEGIN;
CREATE ROLE :"admin" LOGIN PASSWORD :'admin_password' CONNECTION LIMIT 4;
CREATE ROLE :"auth" LOGIN PASSWORD :'auth_password' CONNECTION LIMIT 4;
CREATE ROLE :"rest" LOGIN NOINHERIT PASSWORD :'rest_password' CONNECTION LIMIT 4;
CREATE ROLE :"storage" LOGIN NOINHERIT PASSWORD :'storage_password' CONNECTION LIMIT 4;
CREATE ROLE :"anon" NOLOGIN;
CREATE ROLE :"app_user" NOLOGIN;
CREATE ROLE :"storage_service" NOLOGIN;
GRANT :"anon", :"app_user" TO :"rest", :"storage" WITH INHERIT FALSE;
GRANT :"storage_service" TO :"storage" WITH INHERIT FALSE;
COMMIT;

CREATE DATABASE :"project" TEMPLATE template0 ALLOW_CONNECTIONS false CONNECTION LIMIT 18;
BEGIN;
REVOKE ALL ON DATABASE :"project" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"project" TO :"admin", :"auth", :"rest", :"storage";
ALTER ROLE :"auth" IN DATABASE :"project" SET search_path = auth;
ALTER DATABASE :"project" SET statement_timeout = '5s';
ALTER DATABASE :"project" SET lock_timeout = '2s';
ALTER DATABASE :"project" SET idle_in_transaction_session_timeout = '10s';
ALTER DATABASE :"project" ALLOW_CONNECTIONS true;
COMMIT;

\connect :project
BEGIN;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA app AUTHORIZATION :"admin";
CREATE SCHEMA auth AUTHORIZATION :"auth";
CREATE SCHEMA storage AUTHORIZATION :"storage";
CREATE SCHEMA guard;
GRANT USAGE ON SCHEMA guard TO :"anon", :"app_user";
GRANT USAGE ON SCHEMA app TO :"anon", :"app_user";
GRANT USAGE ON SCHEMA storage TO :"anon", :"app_user", :"storage_service";

ALTER DEFAULT PRIVILEGES FOR ROLE :"admin" REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

SELECT format(
    'CREATE FUNCTION guard.check_token() RETURNS void
     LANGUAGE plpgsql SET search_path = pg_catalog AS $guard$
     BEGIN
       IF current_user = %L THEN
         RETURN;
       END IF;
       IF current_setting(''request.jwt.claims'', true)::jsonb->>''iss'' IS DISTINCT FROM %L THEN
         RAISE insufficient_privilege USING MESSAGE = ''Invalid token issuer'';
       END IF;
     END;
     $guard$', :'anon', :'issuer'
) \gexec
REVOKE ALL ON FUNCTION guard.check_token() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION guard.check_token() TO :"anon", :"app_user";

SET ROLE :"admin";
CREATE TABLE app.notes (owner_id uuid PRIMARY KEY, body text NOT NULL);
ALTER TABLE app.notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_note ON app.notes FOR ALL TO :"app_user"
    USING (owner_id = (current_setting('request.jwt.claims', true)::jsonb->>'sub')::uuid)
    WITH CHECK (owner_id = (current_setting('request.jwt.claims', true)::jsonb->>'sub')::uuid);
GRANT SELECT ON app.notes TO :"anon";
GRANT SELECT, INSERT ON app.notes TO :"app_user";
CREATE FUNCTION app.who_am_i() RETURNS uuid LANGUAGE sql STABLE
    AS $$ SELECT (current_setting('request.jwt.claims', true)::jsonb->>'sub')::uuid $$;
REVOKE EXECUTE ON FUNCTION app.who_am_i() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.who_am_i() TO :"app_user";
RESET ROLE;
COMMIT;
