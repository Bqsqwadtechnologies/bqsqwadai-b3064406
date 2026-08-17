import { createFileRoute } from '@tanstack/react-router'
import { createHmac, timingSafeEqual } from 'crypto'

/**
 * Public security-event receiver for external monitors or high-risk actions.
 */
export const Route = createFileRoute('/api/public/webhook')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const signature = request.headers.get('x-webhook-signature')
        const body = await request.text()

        // ALWAYS verify signature before processing (using a project secret)
        const secret = process.env['WEBHOOK_SECRET'] || 'development-fallback-only-never-prod'
        const expected = createHmac('sha256', secret)
          .update(body).digest('hex')
        
        if (!signature || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
          const { recordSecurityEvent } = await import('@/lib/monitoring.server');
          await recordSecurityEvent({
            kind: 'security.invalid_webhook',
            subject: 'external-api',
            detail: 'A signed webhook arrived with an invalid signature.',
            ip: request.headers.get('cf-connecting-ip')
          }).catch(() => {});
          return new Response('Invalid signature', { status: 401, headers: { 'X-Robots-Tag': 'noindex' } })
        }

        const payload = JSON.parse(body)
        // Handle verified events (e.g. external security alerts)
        return new Response('ok', { headers: { 'X-Robots-Tag': 'noindex' } })
      }
    }
  }
})
