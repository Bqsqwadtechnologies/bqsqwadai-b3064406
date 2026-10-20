import { createFileRoute } from '@tanstack/react-router';
import { adminQuery, adminSetDoc } from '@/lib/firebase-admin.server';
import { alertAdmin } from '@/lib/monitoring.server';
import { z } from 'zod';

// We reuse the existing logic in reconciliation.server.ts but add a ledger-sum check
// to verify the 'credits' field on user documents matches the transaction history.

export const Route = createFileRoute('/api/public/credit-reconcile')({
  server: {
    handlers: {
      GET: async ({ request }) => handle(request),
      POST: async ({ request }) => handle(request),
    }
  }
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
  
  const header = request.headers.get('x-cron-secret') ?? 
                 (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const provided = header || (new URL(request.url).searchParams.get('key') ?? '');
  
  if (!provided || !timingSafeEqual(provided, secret)) {
    return new Response('Unauthorized', { status: 401 });
  }

  try {
    const { runCreditReconciliation, reconcileUserBalances, auditLegacyOrganizationWallets, auditLegacyCreditLedger } = await import('@/lib/reconciliation.server');

    // Run standard AI usage reconciliation
    const aiUsage = await runCreditReconciliation(400);
    
    // Run ledger-to-balance reconciliation for active users
    const balanceRecon = await reconcileUserBalances(100);
    // Read-only preflight only: never move legacy organization-wallet funds here.
    const organizationWalletAudit = await auditLegacyOrganizationWallets(200);
    const legacyCreditLedgerAudit = await auditLegacyCreditLedger(200);

    return Response.json({
      ok: true,
      aiUsage: {
        scanned: aiUsage.scanned,
        findings: aiUsage.findings.length,
        released: aiUsage.released,
        usageMigration: aiUsage.usageMigration,
      },
      balances: {
        scanned: balanceRecon.scanned,
        mismatches: balanceRecon.mismatches.length,
        corrected: balanceRecon.corrected,
      },
      organizationWalletAudit,
      legacyCreditLedgerAudit,
      ranAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('credit reconciliation run failed', error);
    return Response.json({ ok: false, error: 'credit_reconciliation_failed' }, { status: 500 });
  }
}
