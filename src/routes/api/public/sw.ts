import { createFileRoute } from '@tanstack/react-router';
import fs from 'fs';
import path from 'path';

/**
 * Ensures sw.js is served with the correct Content-Type (application/javascript)
 * even if the hosting provider has generic defaults. This is critical for PWA activation.
 */
export const Route = createFileRoute('/api/public/sw')({
  server: {
    handlers: {
      GET: async () => {
        try {
          // Use absolute path in the worker virtual filesystem
          const swPath = path.resolve(process.cwd(), 'public/sw.js');
          const body = fs.readFileSync(swPath, 'utf8');
          
          return new Response(body, {
            headers: {
              'Content-Type': 'application/javascript; charset=utf-8',
              'Service-Worker-Allowed': '/',
              'Cache-Control': 'no-cache, no-store, must-revalidate',
            },
          });
        } catch (error) {
          console.error('[sw-api] Failed to read sw.js:', error);
          return new Response('console.error("Service worker file not found");', {
            status: 404,
            headers: { 'Content-Type': 'application/javascript' }
          });
        }
      },
    },
  },
});
