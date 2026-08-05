-- Explicit, owner-scoped access control for the private 'generations' bucket.
-- The app itself serves files through a signed server route using the service
-- role, which bypasses RLS; these policies deny everything else by default.

DROP POLICY IF EXISTS "generations_owner_select" ON storage.objects;
DROP POLICY IF EXISTS "generations_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "generations_owner_update" ON storage.objects;
DROP POLICY IF EXISTS "generations_owner_delete" ON storage.objects;

CREATE POLICY "generations_owner_select"
ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'generations' AND owner = auth.uid());

CREATE POLICY "generations_owner_insert"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'generations' AND owner = auth.uid());

CREATE POLICY "generations_owner_update"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'generations' AND owner = auth.uid())
WITH CHECK (bucket_id = 'generations' AND owner = auth.uid());

CREATE POLICY "generations_owner_delete"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'generations' AND owner = auth.uid());