import { createFileRoute } from '@tanstack/react-router';
import { adminQuery, adminSetDoc } from '@/lib/firebase-admin.server';
import { alertAdmin } from '@/lib/monitoring.server';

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
    const { runCreditReconciliation, reconcileUserBalances, auditLegacyOrganizationWallets, auditLegacyCreditLedger, migrateLegacyCreditLedgerBatch, migrateLegacyOrganizationWalletBatch } = await import('@/lib/reconciliation.server');

    // Migrations are opt-in per call: ?migrate=credit-ledger,org-wallets
    const migrations = new Set((new URL(request.url).searchParams.get('migrate') ?? '').split(',').map((v) => v.trim()).filter(Boolean));

    // Run standard AI usage reconciliation
    const aiUsage = await runCreditReconciliation(400);
    
    // Run ledger-to-balance reconciliation for active users
    const balanceRecon = await reconcileUserBalances(100);
    // Capture read-only snapshots before migration so each scheduled run
    // reports both the pre-migration state and the idempotent import outcomes.
    const organizationWalletAudit = await auditLegacyOrganizationWallets(5000);
    const legacyCreditLedgerAudit = await auditLegacyCreditLedger(5000);

    // Import one bounded page of legacy credit history per authorized cron run.
    // This copies ledger history only; it never adjusts user balances. Stable IDs
    // and source markers make retries idempotent.
    let legacyCreditLedgerMigration: Record<string, unknown>;
    try {
      legacyCreditLedgerMigration = migrations.has('credit-ledger') ? await migrateLegacyCreditLedgerBatch(100) : { skipped: 'not_requested' };
    } catch (error) {
      console.error("legacy credit history migration failed", error);
      legacyCreditLedgerMigration = { ok: false, error: "legacy_credit_migration_failed" };
    }

    // Legacy organization balances are migrated only when canonical Studio PAYG
    // is explicitly enabled in USD. The migrator imports only uniquely mapped
    // owners with no canonical account; existing canonical accounts are never
    // merged or overwritten. Each cron call processes one bounded page.
    let organizationWalletMigration: Record<string, unknown>;
    try {
      organizationWalletMigration = migrations.has('org-wallets') ? await migrateLegacyOrganizationWalletBatch(50) : { skipped: 'not_requested' };
    } catch (error) {
      console.error("legacy organization wallet migration failed", error);
      organizationWalletMigration = { ok: false, error: "legacy_organization_wallet_migration_failed" };
    }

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
      legacyCreditLedgerMigration,
      organizationWalletMigration,
      ranAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error('credit reconciliation run failed', error);
    return Response.json({ ok: false, error: 'credit_reconciliation_failed' }, { status: 500 });
  }
}
