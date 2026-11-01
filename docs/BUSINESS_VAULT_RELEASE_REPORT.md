# BUSINESS_VAULT_RELEASE_REPORT

## On main (website)
- `src/lib/business-vault.server.ts` — ingress gate, redaction, storage meter, two-person export request/approve
- `src/lib/composio-tools.server.ts` — plan catalog tools (not forced BVN/NIN)
- UI: `BusinessExpiryBanner`, `BusinessStorageMeter`, `PlanToolsConnect`
- Tests: `business-vault.test.ts`

## App repo (paired)
- Worker vault/orchestrator/presence/free-credit/composio modules
- Android storage meter, expiry banner, plan tools screen, presence client

## P0 status
1. Vault client forbidden — enforced in server helpers (`assertServerOnly` / no client APIs for vault pages)
2. Export two-person approval — `requestVaultExport` / `approveVaultExport`
3. Plan expiry stops replies — `businessIngressAllowed`
4. Storage meter + addon rules — `storageMeterView`
5. Training exclusions — extend existing training pipeline (not fully rewritten this pass)
6. OTP/BVN/NIN never in vault plaintext — `redactForVault`

## Manual release steps
- Create Play Console in-app products for storage add-ons when catalog defines them
- Set Worker secrets: `COMPOSIO_API_KEY`, vault master key
- Wire `orchestrator-native` into Worker `index.js` stream path
- Wire `POST /presence/ping` and free-credit notify after daily grant

## Unverified
- Full Firebase Storage rules deploy for `vault/**` deny-all clients
- Live ZIP export generation pipeline
- Full `npm run build` in agent environment without private secrets
