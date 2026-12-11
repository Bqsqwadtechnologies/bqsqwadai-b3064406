-- BQ-Codron background runner: advance autopilot tasks every minute while the
-- owner's browser/app is closed. The shared secret is read from Supabase Vault
-- at run time (secret name BILLING_CRON_SECRET); it is never stored here.
-- Re-running this migration replaces the job (cron.schedule upserts by name).
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.schedule(
  'codron-runner',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://project--c140f924-d499-4378-ac83-c2d59e5ba975.lovable.app/api/public/codron-runner',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'BILLING_CRON_SECRET' LIMIT 1)
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  )
  WHERE EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'BILLING_CRON_SECRET');
  $$
);
