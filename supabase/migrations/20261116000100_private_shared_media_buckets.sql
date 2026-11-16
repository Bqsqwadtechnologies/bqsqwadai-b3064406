-- Canonical private media buckets for BQ Sqwad AI.
-- All application reads/writes use trusted server routes with the service role.
-- These RLS policies additionally constrain any direct authenticated access to
-- objects whose second path segment matches the Supabase Auth user ID.
UPDATE storage.buckets
SET public = false
WHERE id IN ('photo', 'files', 'documents', 'ai-training');

DROP POLICY IF EXISTS "bq_media_owner_select" ON storage.objects;
DROP POLICY IF EXISTS "bq_media_owner_insert" ON storage.objects;
DROP POLICY IF EXISTS "bq_media_owner_update" ON storage.objects;
DROP POLICY IF EXISTS "bq_media_owner_delete" ON storage.objects;

CREATE POLICY "bq_media_owner_select"
ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id IN ('photo', 'files', 'documents', 'ai-training')
  AND (storage.foldername(name))[1] = 'users'
  AND (storage.foldername(name))[2] = auth.uid()::text
);

CREATE POLICY "bq_media_owner_insert"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (
  bucket_id IN ('photo', 'files', 'documents', 'ai-training')
  AND (storage.foldername(name))[1] = 'users'
  AND (storage.foldername(name))[2] = auth.uid()::text
);

CREATE POLICY "bq_media_owner_update"
ON storage.objects FOR UPDATE TO authenticated
USING (
  bucket_id IN ('photo', 'files', 'documents', 'ai-training')
  AND (storage.foldername(name))[1] = 'users'
  AND (storage.foldername(name))[2] = auth.uid()::text
)
WITH CHECK (
  bucket_id IN ('photo', 'files', 'documents', 'ai-training')
  AND (storage.foldername(name))[1] = 'users'
  AND (storage.foldername(name))[2] = auth.uid()::text
);

CREATE POLICY "bq_media_owner_delete"
ON storage.objects FOR DELETE TO authenticated
USING (
  bucket_id IN ('photo', 'files', 'documents', 'ai-training')
  AND (storage.foldername(name))[1] = 'users'
  AND (storage.foldername(name))[2] = auth.uid()::text
);
