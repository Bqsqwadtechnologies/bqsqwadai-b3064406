import { createFileRoute } from '@tanstack/react-router';

/**
 * Ensures sw.js is served with the correct Content-Type (application/javascript)
 * even if the hosting provider has generic defaults. This is critical for PWA activation.
 */
export const Route = createFileRoute('/api/public/sw')({
  server: {
    handlers: {
      GET: async () => {
        const sw = await fetch(new URL('../../../../public/sw.js', import.meta.url));
        const body = await sw.text();
        
        return new Response(body, {
          headers: {
            'Content-Type': 'application/javascript; charset=utf-8',
            'Service-Worker-Allowed': '/',
            'Cache-Control': 'no-cache, no-store, must-revalidate',
          },
        });
      },
    },
  },
});
