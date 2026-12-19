BEGIN;
DROP POLICY IF EXISTS hx_buckets ON storage.buckets;
DROP POLICY IF EXISTS hx_objects ON storage.objects;
DROP POLICY IF EXISTS hx_files ON storage.objects;
CREATE POLICY hx_buckets ON storage.buckets FOR ALL TO :"service" USING (true) WITH CHECK (true);
CREATE POLICY hx_objects ON storage.objects FOR ALL TO :"service" USING (true) WITH CHECK (true);
CREATE POLICY hx_files ON storage.objects FOR ALL TO :"app_user"
    USING (split_part(name, '/', 1) = (current_setting('request.jwt.claims', true)::jsonb->>'sub'))
    WITH CHECK (split_part(name, '/', 1) = (current_setting('request.jwt.claims', true)::jsonb->>'sub'));
COMMIT;
