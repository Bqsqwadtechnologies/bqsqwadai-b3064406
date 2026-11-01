# BUSINESS_AI_RELEASE_REPORT

## Shipped on main
- Multi-plan entitlements + admin grant mirror
- `business-ai.server.ts` agent list/save + feature keys
- `business-verification.server.ts` single-use signed verification links (no secrets in chat)
- Business plan cards (website + Android components)
- Audit helper `appendBusinessAudit`

## Not full product yet
- End-to-end playbook runner UI (change DOB / BVN / open account) in production widgets
- Live bank API connectors (mock path only via integrations registry later)
- Deactivate-integration hard block in Worker action registry

## Security rules
- Chat models never receive OTP, BVN, or NIN
- Verification links HMAC-signed, single-use, TTL
"
