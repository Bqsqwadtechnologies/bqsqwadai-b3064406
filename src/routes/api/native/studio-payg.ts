/**
 * Native projection of the canonical Studio PAYG wallet.
 * Android never reads or writes wallet balances directly in Firestore.
 */
import { createFileRoute } from "@tanstack/react-router";
import { withNativeUser, nativeError } from "@/lib/native-api.server";

export const Route = createFileRoute("/api/native/studio-payg")({
  server: {
    handlers: {
      GET: async ({ request }) => withNativeUser(request, async (user) => {
        const url = new URL(request.url);
        const orgId = String(url.searchParams.get("orgId") || "").trim();
        const organizationApi = await import("@/lib/organization.server");
        if (!orgId) {
          const organizations = await organizationApi.listMyOrganizations(user);
          return Response.json({ organizations: organizations.map((org) => ({ id: org.id, name: org.name, ownerUid: org.ownerUid })) });
        }
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(orgId)) {
          return Response.json({ error: "A valid organization ID is required." }, { status: 400 });
        }
        const { requireMembership } = organizationApi;
        await requireMembership(user, orgId, "org.read");
        const payg = await import("@/lib/studio-payg.server");
        const [settings, account, rates, ledger] = await Promise.all([
          payg.getSettings(),
          payg.getAccount(orgId),
          payg.listRates(),
          payg.listLedger(orgId, 25),
        ]);
        return Response.json({
          orgId,
          account,
          settings: {
            enabled: settings.enabled,
            currency: settings.currency,
            minDeposit: settings.minDeposit,
            depositPresets: settings.depositPresets,
          },
          rates: rates.filter((rate) => rate.active),
          ledger,
          source: "studioPaygAccounts",
        });
      }),

      POST: async ({ request }) => withNativeUser(request, async (user) => {
        let body: unknown;
        try {
          body = await request.json();
        } catch {
          return nativeError("Invalid JSON body.", 400);
        }

        const payload = body as {
          action?: string;
          orgId?: string;
          amount?: number;
          origin?: string;
          currency?: string;
          estimatedMinutes?: number;
          durationSeconds?: number;
          mode?: "plan" | "payg";
        };

        const action = String(payload.action || "").trim();
        const orgId = String(payload.orgId || "").trim();

        if (!orgId || !/^[A-Za-z0-9_-]{1,128}$/.test(orgId)) {
          return nativeError("A valid organization ID is required.", 400);
        }

        const organizationApi = await import("@/lib/organization.server");
        await organizationApi.requireMembership(user, orgId, "org.write");
        const payg = await import("@/lib/studio-payg.server");

        switch (action) {
          case "deposit": {
            const amount = Number(payload.amount);
            if (!Number.isFinite(amount) || amount <= 0) {
              return nativeError("A positive deposit amount is required.", 400);
            }
            const origin = String(payload.origin || "https://bqsqwadai.com");
            const deposit = await payg.createDeposit(user, orgId, amount, origin, payload.currency);
            return Response.json({ ok: true, deposit });
          }

          case "reserve_session": {
            const minutes = Math.max(1, Number(payload.estimatedMinutes || 60));
            const quoteAmount = await payg.quote("studio.stream.hour", minutes / 60);
            try {
              await payg.ensureBalance(user, orgId, "studio.stream.hour", minutes / 60);
              const account = await payg.getAccount(orgId);
              return Response.json({
                ok: true,
                orgId,
                estimatedMinutes: minutes,
                estimatedCostUsd: quoteAmount,
                currentBalanceUsd: account.balanceUsd,
                canStream: true,
              });
            } catch (err) {
              if (err instanceof payg.DepositRequiredError) {
                return Response.json({
                  ok: false,
                  orgId,
                  estimatedMinutes: minutes,
                  estimatedCostUsd: quoteAmount,
                  currentBalanceUsd: err.balance,
                  canStream: false,
                  error: "DEPOSIT_REQUIRED",
                  needed: err.needed,
                }, { status: 402 });
              }
              throw err;
            }
          }

          case "heartbeat": {
            const account = await payg.getAccount(orgId);
            const hourlyRate = (await payg.quote("studio.stream.hour", 1)) || 1.0;
            const balance = account.balanceUsd;
            const remainingMinutes = (balance / hourlyRate) * 60;
            if (balance <= 0) {
              return Response.json({
                ok: true,
                canContinue: false,
                remainingMinutes: 0,
                balanceUsd: balance,
                reason: "insufficient_balance",
              });
            }
            return Response.json({
              ok: true,
              canContinue: true,
              lowBalance: remainingMinutes <= 5,
              remainingMinutes: Math.max(0, Math.round(remainingMinutes)),
              balanceUsd: balance,
            });
          }

          case "end_session": {
            const durationSeconds = Math.max(0, Number(payload.durationSeconds || 0));
            const hours = durationSeconds / 3600;
            let charged = 0;
            if (hours > 0) {
              try {
                await payg.charge(user, orgId, "studio.stream.hour", hours, `Studio live session: ${Math.round(durationSeconds)}s`);
                charged = (await payg.quote("studio.stream.hour", hours)) || 0;
              } catch (e) {
                console.error("Studio session end charge error:", e);
              }
            }
            const account = await payg.getAccount(orgId);
            return Response.json({
              ok: true,
              orgId,
              durationSeconds,
              chargedUsd: charged,
              balanceUsd: account.balanceUsd,
            });
          }

          case "set_mode": {
            const mode = payload.mode === "payg" ? "payg" : "plan";
            await payg.setMode(orgId, mode);
            return Response.json({ ok: true, orgId, mode });
          }

          default:
            return nativeError(`Unsupported studio action: ${action}`, 400);
        }
      }),
    },
  },
});
