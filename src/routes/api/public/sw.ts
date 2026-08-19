import { createFileRoute } from '@tanstack/react-router';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Ensures sw.js is served with the correct Content-Type (application/javascript)
 * even if the hosting provider has generic defaults. This is critical for PWA activation.
 */
export const Route = createFileRoute('/api/public/sw')({
  server: {
    handlers: {
      GET: async () => {
        try {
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
          return new Response(`console.error("Service worker file not found at " + ${JSON.stringify(process.cwd())});`, {
            status: 200, // Return 200 with error log to avoid 500 html shell
            headers: { 'Content-Type': 'application/javascript' }
          });
        }
      },
    },
  },
});
