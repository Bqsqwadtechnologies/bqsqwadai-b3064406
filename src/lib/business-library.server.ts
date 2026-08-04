/**
 * Seed content for the Business Plan library.
 *
 * Bodies are encrypted before they are written to Firestore (see
 * `business.server.ts` → `encryptText`), so confidential business content is
 * never stored in plaintext at rest.
 */
import type { BusinessCategory } from "@/lib/business-catalog";

export type SeedResource = {
  id: string;
  title: string;
  summary: string;
  category: BusinessCategory;
  minTier: "business_starter" | "business_professional" | "business_premium" | "business_enterprise";
  readMinutes: number;
  tags: string[];
  downloadName?: string;
  body: string;
};

export const SEED_RESOURCES: SeedResource[] = [
  {
    id: "master-business-plan",
    title: "The Master Business Plan Template",
    summary:
      "A complete, investor-ready business plan structure with prompts for every section — from executive summary to exit strategy.",
    category: "business-plans",
    minTier: "business_starter",
    readMinutes: 12,
    tags: ["template", "investors", "foundations"],
    downloadName: "bqsqwad-master-business-plan.md",
    body: `# Master Business Plan Template

## 1. Executive summary
Write this last. In one page: what you sell, who buys it, why now, the traction you already have, and the amount you are raising or the profit you are targeting.

## 2. Problem and opportunity
- The specific pain, quantified in money or hours lost.
- Who feels it most acutely (segment, size, budget owner).
- Why existing options fail them.

## 3. Solution
Describe the product in the customer's language. Then list the three capabilities competitors cannot copy in 12 months.

## 4. Market
- TAM / SAM / SOM with the arithmetic shown.
- Bottom-up sizing: reachable accounts x realistic price x expected win rate.

## 5. Business model
Pricing, packaging, contract length, gross margin per unit, and the single metric that drives revenue.

## 6. Go-to-market
Channel by channel: expected CAC, payback period, and the first 90-day experiment plan.

## 7. Operations
Suppliers, delivery, support model, tooling, and the automation you will put in place before you hire.

## 8. Team
Founders, key hires in order of urgency, advisory gaps.

## 9. Financial plan
Three-year P&L, cash-flow, headcount plan, and a break-even chart. Show the assumptions table separately so a reader can challenge one number without rebuilding the model.

## 10. Risks and mitigations
Name the five risks that could end the company and what reduces each one.

## 11. Milestones
Quarterly, measurable, and tied to the funding you are requesting.

## 12. Appendix
Letters of intent, pipeline detail, product screenshots, technical architecture.`,
  },
  {
    id: "ai-first-operating-strategy",
    title: "The AI-First Operating Strategy",
    summary:
      "How to redesign a company around AI assistants: which processes to automate first, how to measure it, and how to keep humans in the loop.",
    category: "strategy",
    minTier: "business_starter",
    readMinutes: 10,
    tags: ["automation", "operations", "playbook"],
    body: `# The AI-First Operating Strategy

## Step 1 — Inventory the work
List every repeated task in the company with three columns: hours per week, error cost, and how much of it is text, voice, or image. Anything above four hours a week that is mostly language is a first candidate.

## Step 2 — Rank by (volume x clarity) / risk
High volume, clear rules, low downside. Customer FAQs, quote drafting, invoice extraction, appointment booking and lead qualification almost always win the first round.

## Step 3 — Assistant per process, not per department
Give each assistant one job, one knowledge base and one success metric. Departmental "do everything" bots fail because nobody owns their accuracy.

## Step 4 — Human review gates
Automate the draft, keep the approval. Move to full automation only after two weeks of >95% approval without edits.

## Step 5 — Instrument everything
Track containment rate, average handling time, edits per draft, escalation rate and cost per resolved conversation. Review weekly.

## Step 6 — Compound it
Every resolved conversation becomes training data. Feed approved answers back into the knowledge base monthly so quality rises without new spend.`,
  },
  {
    id: "financial-model-blueprint",
    title: "Financial Planning Blueprint & Model Structure",
    summary:
      "The exact tab structure for a defensible financial model, plus the ratios investors and banks check first.",
    category: "financial",
    minTier: "business_starter",
    readMinutes: 11,
    tags: ["finance", "model", "cash-flow"],
    downloadName: "bqsqwad-financial-model-structure.md",
    body: `# Financial Planning Blueprint

## Model structure
1. **Assumptions** — every input in one tab, colour-coded, nothing hardcoded elsewhere.
2. **Revenue build** — units x price x churn, by product and channel.
3. **Cost of delivery** — variable costs per unit, including AI/inference and payment fees.
4. **Payroll** — role, start month, salary, taxes, tools.
5. **Operating expenses** — marketing, rent, software, professional fees.
6. **P&L / Cash flow / Balance sheet** — driven only by the tabs above.
7. **Scenarios** — base, slow, fast. One switch cell.

## Ratios to keep visible
- Gross margin %
- CAC and CAC payback (months)
- LTV : CAC (target > 3:1)
- Net revenue retention
- Burn multiple (net burn / net new ARR)
- Runway in months
- Break-even month and the revenue required for it

## Discipline rules
- Never model a growth rate you have not achieved for two consecutive months.
- Model collections, not invoices: cash arrives late.
- Keep a 3-month buffer as an untouchable line.
- Re-forecast monthly; keep the original so variance is visible.`,
  },
  {
    id: "marketing-plan-90-days",
    title: "The 90-Day Marketing Plan",
    summary:
      "A week-by-week marketing plan for a small team: positioning, channels, content engine, and the metrics that decide what survives.",
    category: "marketing",
    minTier: "business_starter",
    readMinutes: 9,
    tags: ["marketing", "launch", "content"],
    body: `# The 90-Day Marketing Plan

## Weeks 1-2 — Positioning
One sentence: for [segment] who [pain], we are the [category] that [differentiator]. Test it on ten prospects; if they repeat it back accurately, keep it.

## Weeks 3-4 — Foundation
Landing page with one promise and one call to action. Analytics, conversion events, and a lead capture that lands in your CRM. Set up an AI assistant on the site to qualify and book.

## Weeks 5-8 — Two channels only
Pick one outbound (email, direct sales, partnerships) and one inbound (search, social, community). Run four experiments per channel with a written hypothesis and a kill date.

## Weeks 9-12 — Double down
Cut anything below target CAC. Reinvest into the winner and build a content engine: one flagship asset a month, ten derivatives, distributed everywhere.

## Metrics
Visitor → lead %, lead → meeting %, meeting → close %, CAC by channel, and content-assisted revenue. Review every Monday, 30 minutes, same dashboard.`,
  },
  {
    id: "startup-launch-guide",
    title: "Zero-to-Launch Startup Guide",
    summary:
      "From idea validation to first paying customer in eight weeks, including the legal, banking and tooling checklist.",
    category: "startup",
    minTier: "business_starter",
    readMinutes: 13,
    tags: ["startup", "validation", "checklist"],
    body: `# Zero-to-Launch Startup Guide

## Phase 1 — Validate (weeks 1-2)
Twenty problem interviews. No pitching. You are looking for a pain people already spend money or hours on. Write down their exact words — they become your copy.

## Phase 2 — Commit (week 3)
Register the company, open a business bank account, set up accounting, and pick your payment provider. Get invoicing working before the product does.

## Phase 3 — Build the thin slice (weeks 4-6)
One workflow, end to end, for one segment. It should be embarrassing in scope and excellent in the single thing it does.

## Phase 4 — Sell it (weeks 7-8)
Charge from the first customer. Discounts are fine; free is not — free users hide the truth about value.

## Launch checklist
- Company registration and tax ID
- Business bank account and payment provider verified
- Terms of service, privacy policy, data processing terms
- Domain, email, analytics, CRM, support inbox
- Backups and access control on every system
- One-page investor or bank update template`,
  },
  {
    id: "growth-roadmap",
    title: "The Growth Roadmap: 0 to $1M ARR",
    summary:
      "Stage-by-stage priorities, the one bottleneck to fix at each revenue band, and what to ignore until later.",
    category: "growth",
    minTier: "business_professional",
    readMinutes: 10,
    tags: ["growth", "roadmap", "arr"],
    body: `# Growth Roadmap: 0 to $1M ARR

## $0-50k — Prove value
Founder-led sales only. Talk to every customer. The bottleneck is problem-solution fit; the metric is repeat usage.

## $50-150k — Prove repeatability
Document the sales motion so a second person can run it. Bottleneck: an unwritten process living in the founder's head.

## $150-400k — Prove retention
Onboarding, support SLAs and health scoring. Bottleneck: churn. Do not add channels while retention leaks.

## $400-700k — Prove acquisition
Now scale the one channel with proven CAC payback under 12 months. Bottleneck: pipeline volume.

## $700k-1M — Prove the machine
Hire ahead of demand in delivery, behind demand everywhere else. Bottleneck: capacity and quality consistency.

## Ignore until $1M
Rebrands, conferences, second products, international expansion, and any tool that requires a migration project.`,
  },
  {
    id: "ai-business-ideas",
    title: "37 AI Business Ideas With Real Revenue Models",
    summary:
      "Vetted AI service and product ideas by industry, each with the buyer, the pricing model and the fastest path to a first customer.",
    category: "ai-ideas",
    minTier: "business_professional",
    readMinutes: 14,
    tags: ["ideas", "revenue", "services"],
    body: `# 37 AI Business Ideas With Real Revenue Models

## Service businesses (fastest cash)
1. **AI receptionist for clinics** — books, reschedules, answers insurance questions. $300-900/mo per location.
2. **Restaurant order and reservation assistant** — WhatsApp first. $150-400/mo per outlet.
3. **Hotel concierge assistant** — multilingual guest chat and upsells. $400-1,200/mo.
4. **School admissions assistant** — answers parents 24/7, captures applications. $250-800/mo.
5. **Bank branch FAQ and lead router** — compliance-reviewed answers only. Enterprise contract.
6. **Church community assistant** — service times, giving, prayer requests. $50-150/mo.
7. **Real-estate lead qualifier** — pre-qualifies budget and timeline. $200-600/mo per agency.
8. **E-commerce support and recommendation bot** — deflects tickets, raises AOV. 2-5% of recovered revenue.
9. **Recruitment screening assistant** — structured pre-interviews. Per-role fee.
10. **Invoice and receipt extraction service** — per-document pricing for accountants.

## Productised offers
11. Website chat widget setup + 30 days tuning — $999 one-time, $199/mo retainer.
12. Knowledge-base cleanup and AI training — $1,500 per department.
13. AI SOP writer for franchises — per-location licence.
14. Multilingual content localisation — per 1,000 words.
15. Call-centre QA scoring on 100% of calls — per seat.
16. Sales-call summariser and CRM autofill — per rep, per month.
17. Proposal and tender drafting service — per document with a success fee.
18. Compliance document reviewer — retainer plus per-review fee.

## Vertical SaaS
19-30. Pick one industry above and build the assistant into the workflow tool they already open every morning: bookings, dispatch, case notes, inventory, menus, class registers, ward rounds, tenant requests, member renewals, loan applications, delivery routing, or field-service checklists. Charge per location or per seat.

## Data and enablement
31. Internal AI training for staff — per cohort.
32. AI policy and governance pack for regulated firms — one-time plus annual review.
33. Prompt and workflow library subscription for an industry.
34. Analytics dashboards on AI conversation data.
35. Voice-of-customer reports from support transcripts.
36. Automated monthly business review generation for SMEs.
37. AI-assisted grant and tender monitoring for NGOs and government suppliers.

## How to get the first customer this month
Pick one idea. List twenty local businesses that fit. Build a working demo on the first one's real public FAQ. Show it, then charge for the setup.`,
  },
  {
    id: "support-automation-playbook",
    title: "Customer Support Automation Playbook",
    summary:
      "Deflect 60% of tickets without damaging satisfaction: knowledge structure, escalation design and QA loops.",
    category: "strategy",
    minTier: "business_professional",
    readMinutes: 8,
    tags: ["support", "automation", "cx"],
    body: `# Customer Support Automation Playbook

## Structure the knowledge first
One question per article. Answer in the first two lines. Add the edge cases below. Assistants inherit the quality of your structure, so fix the structure before blaming the model.

## Design escalation like an airline
Three attempts, then a human — with the full transcript, the detected intent and the customer record attached. Never make a customer repeat themselves.

## Tone rules
Short sentences. No apologies stacked on apologies. Confirm the action taken and the next step with a time.

## QA loop
Sample 20 conversations weekly. Score accuracy, tone, and resolution. Every failure becomes either a knowledge fix or a guardrail — never a one-off patch.

## Targets by month three
Containment 55-65%, first response under 10 seconds, CSAT within 2 points of your human baseline, cost per resolution down 70%.`,
  },
  {
    id: "enterprise-security-pack",
    title: "Enterprise AI Security & Compliance Pack",
    summary:
      "The controls, policies and answers enterprise procurement asks for before they approve an AI vendor.",
    category: "resources",
    minTier: "business_premium",
    readMinutes: 12,
    tags: ["security", "compliance", "enterprise"],
    downloadName: "bqsqwad-enterprise-security-pack.md",
    body: `# Enterprise AI Security & Compliance Pack

## Access control
- Role-based access enforced server-side on every endpoint.
- SSO with enforced MFA for privileged roles.
- Least privilege by default; quarterly access reviews with evidence.

## Data protection
- TLS 1.2+ in transit; AES-256 at rest.
- Field-level encryption for confidential business content.
- Documented retention and deletion timelines per data class.
- Regional storage commitments where required.

## Logging and monitoring
- Immutable audit log of authentication, authorisation failures and admin actions.
- Unauthorised access attempts recorded with user, route, timestamp and IP.
- Alerting thresholds on anomalous access patterns.

## AI-specific controls
- Prompt and output logging with PII redaction.
- Human-in-the-loop gates for financial, medical and legal outputs.
- Model and provider change log.
- No customer data used for third-party model training.

## Vendor questionnaire answers to prepare
Sub-processor list, incident response SLA, penetration test summary, business continuity plan, DPA template, and a named security contact.`,
  },
  {
    id: "multi-branch-operations",
    title: "Multi-Branch & Franchise AI Operations Manual",
    summary:
      "Roll out AI assistants across locations with consistent quality: templates, permissions, reporting and local overrides.",
    category: "growth",
    minTier: "business_premium",
    readMinutes: 9,
    tags: ["multi-branch", "franchise", "operations"],
    body: `# Multi-Branch & Franchise AI Operations Manual

## One template, local overrides
Maintain a master assistant configuration centrally. Branches may override only opening hours, contact details, menu or stock, and language. Everything else inherits.

## Permission model
- Group admin: create branches, edit the master template, view all analytics.
- Branch manager: edit local overrides, view own analytics, manage own team.
- Agent: handle escalations only.

## Rollout sequence
Two pilot branches for three weeks, then a cohort of ten, then the rest. Publish a weekly league table of containment and CSAT — visibility drives adoption faster than mandates.

## Reporting
Every branch gets the same five numbers. Group leadership gets the same five plus variance and outliers. Nothing else in the monthly pack.

## Failure modes to watch
Local staff disabling the assistant during rushes, stale local data, and duplicated knowledge that contradicts the master template.`,
  },
];