# Roadmap — Organization AI + Business AI upgrade

- [ ] Verify current snapshot ancestry, branding reset and File Box metadata tests, audit admin trust/runtime availability; GitHub repository/branch sync requires Project Settings verification, not local internal remotes. No deployment or production migrations.

- [x] Current continuation: fix credit-helper type errors and add native File Box/request-id regression tests; automatic preview build OK. Worker runtime, signed-in shared-balance and payment flows remain unverified; no deployment, workflows, Paystack changes or live balance migration.

- [ ] Urgent website billing/consent: atomic shared chat settlement, remove active trial and duplicate free-request allowances, persist/reconcile consent, focused tests and verify available Worker integration; preserve Paystack/workflows.

- [ ] Latest provider pricing: $0.1199 canonical conversion, exact per-token defaults, admin controls, proportional voice/camera/transcription, separate tokens, atomic usage settlement, regression checks; Paystack unchanged.

- [x] Uploaded pricing: centrally saved 600% markup, 0% extra fee, $0.07999/credit; Tavily 1.7/5, 12 calculation tests and billing-path audit
- [ ] Provider-cost rollout: no tokenPricingRules exist in live Firebase; model-specific costs need configuration before real charge verification. Voice/transcription and legacy media paths still require usage settlement integration; do not claim full coverage.
- [ ] Connect Cloudflare API after the latest workspace move — connection card declined; awaits user approval, do not reopen unless requested

- [x] Remove unwanted Business reply defaults, preserving explicit owner choices — neutral shared reply instruction and blank new-assistant persona; existing saved settings untouched
- [x] Complete this continuation: correct multi-step/cached chat billing, clarify active admin price controls, preserve drafts after failed saves, validate active provider rates, and run 24 regression checks
- [ ] Authenticated live charge and Business reply verification — needs a Firebase-signed-in test account and configured model-specific provider rates; public Business/Guide/Admin access checks passed, not a paid-flow verification
- [x] Add private configurable provider-cost markup and image usage settlement
- [x] Apply plan-included feature exemptions to chat/images/search and retain separate search pricing
- [ ] Extend measured provider-cost billing to remaining AI/media paths (requires provider-specific usage rates)

- [x] Sign-in required before AI replies (chat + companion chats)
- [x] Admin dashboard password (server-enforced) + settings card
- [x] Studio: one-click Start service, pre-stream check, analytics screen, caption billing
- [x] Business owner AI Studio (design, training, versions, reset, settings-leak guard)
- [x] Fix: signed-out main chat shows sign-in prompt
- [ ] Admin Test Center (pass/fail)
- [ ] One admin table for all feature and add-on prices
- [ ] Marketing design polish
- [ ] Final report

- [ ] Marketing: free visitor growth plan (research + ranked actions)
- [ ] Business workspace: phone-friendly layout + owner (super admin) assigns team roles e.g. customer care
- [ ] Uploaded studio spec (AI Director, Layout Studio, lyrics) — awaiting user priority
