/**
 * Persistent background worker for the BQ Sqwad AI Agent long-video training
 * pipeline. Called by the scheduler (or any trusted caller with the cron
 * secret), so uploaded videos keep processing after the administrator closes
 * the dashboard or logs out. Each call advances every active job by exactly one
 * bounded step.
 */
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/api/public/video-training-worker')({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    },
  },
});

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function handle(request: Request): Promise<Response> {
  const secret = process.env['BILLING_CRON_SECRET'];
  if (!secret) return new Response('Not configured', { status: 503 });

  const header =
    request.headers.get('x-cron-secret') ??
    (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const provided = header || (new URL(request.url).searchParams.get('key') ?? '');
  if (!provided || !timingSafeEqual(provided, secret)) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const { runVideoTrainingWorker } = await import('@/lib/video-training.server');
    const result = await runVideoTrainingWorker(6);
    return Response.json(result);
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : 'Worker failed' },
      { status: 500 },
    );
  }
}
