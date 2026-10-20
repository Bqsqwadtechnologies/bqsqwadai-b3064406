import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@/lib/firebase-admin.server", () => ({ adminQuery: vi.fn(), adminSetDoc: vi.fn() }));
vi.mock("@/lib/monitoring.server", () => ({ alertAdmin: vi.fn() }));
const mocks = vi.hoisted(() => ({ credit: vi.fn(), wallet: vi.fn(), usage: vi.fn(), balances: vi.fn() }));
vi.mock("@/lib/reconciliation.server", () => ({
  runCreditReconciliation: mocks.usage, reconcileUserBalances: mocks.balances,
  auditLegacyOrganizationWallets: vi.fn(async () => ({})), auditLegacyCreditLedger: vi.fn(async () => ({})),
  migrateLegacyCreditLedgerBatch: mocks.credit, migrateLegacyOrganizationWalletBatch: mocks.wallet,
}));
import { Route } from "./credit-reconcile";
const get = (Route as unknown as { server: { handlers: { GET: (input: { request: Request }) => Promise<Response> } } }).server.handlers.GET;
const send = (query = "", authorized = true) => get({ request: new Request(`http://localhost:8080/api/public/credit-reconcile${query}`, {
  headers: authorized ? { "x-cron-secret": "local-test-only" } : {},
}) });
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("BILLING_CRON_SECRET", "local-test-only");
  mocks.usage.mockResolvedValue({ scanned: 0, findings: [], released: 0 });
  mocks.balances.mockResolvedValue({ scanned: 0, mismatches: [], corrected: 0 });
  mocks.credit.mockResolvedValue({ imported: 0 });
  mocks.wallet.mockResolvedValue({ imported: 0 });
});
describe("explicit legacy migration opt-in", () => {
  it("does not run either migration during ordinary reconciliation", async () => {
    const response = await send();
    expect(response.status).toBe(200);
    expect(mocks.credit).not.toHaveBeenCalled();
    expect(mocks.wallet).not.toHaveBeenCalled();
    expect((await response.json()).organizationWalletMigration).toEqual({ skipped: "not_requested" });
  });
  it("runs only the explicitly requested bounded credit-ledger migration", async () => {
    await send("?migrate=credit-ledger");
    expect(mocks.credit).toHaveBeenCalledWith(100);
    expect(mocks.wallet).not.toHaveBeenCalled();
  });
  it("runs only the explicitly requested bounded wallet migration", async () => {
    await send("?migrate=org-wallets");
    expect(mocks.wallet).toHaveBeenCalledWith(50);
    expect(mocks.credit).not.toHaveBeenCalled();
  });
  it("refuses unauthenticated migration requests before any reconciliation", async () => {
    expect((await send("?migrate=org-wallets,credit-ledger", false)).status).toBe(401);
    expect(mocks.usage).not.toHaveBeenCalled();
    expect(mocks.credit).not.toHaveBeenCalled();
    expect(mocks.wallet).not.toHaveBeenCalled();
  });
});