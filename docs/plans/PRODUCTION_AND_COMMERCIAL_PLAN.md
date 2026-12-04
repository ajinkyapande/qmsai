# Production, hosting, website and pricing plan

**Status:** Draft for the owner's decision, 2026-12-02. Nothing here is built or decided. Figures marked *estimate* are
rough and must be checked (AWS Pricing Calculator, vendor quotes, a few customer conversations) before any commitment.
This is not legal, tax or regulatory advice.

## 0. First, one thing to settle: "pharmaceutical" or "medical device"?

The product as built follows **ISO 13485:2016** (medical devices) and EU MDR; Reach Global India makes sterilization
packaging, PPE and dental consumables. Pharmaceutical manufacturers work under different rules (GMP / Schedule M,
data-integrity expectations such as ALCOA+, and for computerised systems 21 CFR Part 11 / EU Annex 11) and need things
this product does not have: master batch manufacturing records, OOS/OOT handling, stability studies, qualified-person
release, change control tied to GMP, and so on. The kernel (audit trail, e-signature, workflows, tenancy) is reusable,
but **the modules are not a pharma QMS**.

**Decision needed (ask the Head of Quality / Regulatory Affairs):** is the market *medical-device makers in India*
(CDSCO MDR 2017, ISO 13485), *pharma*, or both? Until answered, sell it as an ISO 13485 QMS for medical-device
companies. Do not claim GMP, Part 11 or Annex 11 compliance.

## 1. What "production" means, and what is missing today

The live site is a **demo**. Real use needs the following. Items marked ◻ are not done.

| Area | Needed for production | Today |
|---|---|---|
| Hosting | Production and a separate validation (pre-release) environment, in India | One demo deployment (Vercel `bom1` + Supabase Mumbai) |
| Domain and e-mail | Own domain, verified sender domain, HTTPS | ◻ `*.vercel.app` cannot send mail to everyone |
| Database | Point-in-time recovery ≥ 7 days, daily dump to a second location, **quarterly restore test** | ◻ Depends on plan; not tested |
| TLS to database | Verified certificate (`verify-full`) | ◻ Known limitation in `docs/deployment.md` |
| Sign-in security | MFA at least for signers and admins; password policy; lockout | ◻ MFA not built (Q-056) |
| Tenant onboarding | A repeatable "create company, users, roles, numbering, plugins" tool | ◻ Done by seed scripts, single demo tenant |
| Tenant offboarding and export | Full export in an open format; records retrievable for the retention period | ◻ Designed, not built |
| Monitoring | Error tracking, uptime check, audit-chain verification alert, missed-cron alert | ◻ Partly designed |
| Software validation package | Vendor evidence the customer can use: requirements, traceability matrix, test evidence, release notes | Partly: the RTM and 100% test gate exist; ◻ no customer-ready package |
| Release process | Protected `main`, immutable deploys, release notes, rollback | Mostly in place |
| Legal | Terms of service, privacy policy, data-processing agreement (DPA), SLA, subprocessor list | ◻ |
| Support | A way to report problems, response targets, an on-call person | ◻ |
| Security assurance | Penetration test; later ISO 27001 or SOC 2 | ◻ |
| Prototype UI | Currently excluded from the coverage gate by decision | ◻ Decide whether to harden before the first paying customer |

## 2. Hosting options

The app is a Next.js application plus PostgreSQL, file storage and e-mail. It was designed to be portable (standard
Postgres only; storage and e-mail behind ports; ADR-0006/0007).

### Option A: managed platform (recommended for the first customers)
No servers to run.

| Piece | Service | Notes |
|---|---|---|
| App and cron | Vercel (Pro), functions in Mumbai `bom1` | Deploys with `pnpm ship:live`; Cron already used |
| Database | Supabase Pro (Postgres, Mumbai) used as plain Postgres, or AWS RDS | PITR, pooler, daily backups; ADR-0007 |
| Files | Supabase Storage (private bucket) or Vercel Blob | Behind the `FileStore` port |
| E-mail | Resend with your own verified domain | Only titles and links are mailed |
| Domain and DNS | Any registrar + Vercel DNS | |
| Monitoring | An error tracker (for example Sentry) + an uptime monitor | scrub record content |
| Secondary backup | A scheduled dump to a storage account in another region/provider | required by ARCHITECTURE §12 |

*Estimate of fixed monthly cost:* roughly ₹15,000–40,000 including Vercel Pro seats, a Supabase Pro project with a
bigger compute add-on, e-mail, monitoring, and a second environment. Check each vendor's current price page.

**Why start here:** the smallest team can run it, nothing to patch, and the architecture already targets it.
**Weaknesses:** two US-owned platforms in the chain (relevant if a customer demands India-only processing, Q-054);
less control; vendor evidence (SOC 2, DPA) must be collected from each.

### Option B: AWS (what to run if you want "just AWS")
The Next.js app runs as a container or on Amplify. Minimum for a production environment in **ap-south-1 (Mumbai)**:

| Piece | AWS service | Why |
|---|---|---|
| App | **ECS Fargate** (2 small tasks, in 2 zones) behind an **Application Load Balancer**, or AWS App Runner | No servers to patch; two copies for availability |
| Database | **RDS PostgreSQL**, Multi-AZ, `db.t4g.medium` to start, automated backups with PITR | The main cost and the main risk |
| Connection pooling | **RDS Proxy** (or PgBouncer in transaction mode) | The app uses `SET LOCAL` per transaction |
| Files | **S3** (private bucket, versioning, optionally Object Lock for retention) | Drop-in for the `FileStore` port |
| E-mail | **SES** (verified domain) | Cheaper than a third party |
| Scheduling | **EventBridge Scheduler** calling the cron route | Replaces Vercel Cron |
| Secrets | **Secrets Manager** or SSM Parameter Store | Never in code |
| DNS, HTTPS | **Route 53** + **ACM** certificates | |
| Edge protection | **WAF** (rate limits, common rules) and CloudFront | |
| Logs and alarms | **CloudWatch** logs, alarms, a dashboard | |
| Network | A VPC with private subnets for the database | Avoid a NAT gateway if possible (it is a large fixed cost) |
| Backups | AWS Backup, plus a copy to another region | |
| Access | IAM roles with least privilege, MFA on the root account, CloudTrail | Auditors ask for this |

*Estimate of fixed monthly cost for production only:* roughly ₹30,000–55,000 (about US$350–650), a second
environment for validation adds about half again. A Multi-AZ `db.t4g.medium` alone is about
[US$0.167 per hour in Mumbai, around US$120 a month before storage and backups](https://sparecores.com/database/aws/db.t4g.medium)
(a third-party figure; confirm in the [AWS Pricing Calculator](https://aws.amazon.com/rds/postgresql/pricing/)).

**Extra work for Option B:** the container image and deployment pipeline; replacing Vercel-specific parts (cron, file
store choice, Workflow with the outbox fallback in ADR-0004); infrastructure-as-code (Terraform or CDK); on-call.
Budget **2–4 weeks of engineering** and ongoing operations time. **Benefits:** one vendor, strongest audit evidence
(AWS Artifact), easy dedicated database per large customer, India-only processing without question.

### Recommendation
1. **Now to the first 3–5 customers:** Option A, hardened (section 3). Cheapest and quickest.
2. **Move to Option B when** a customer requires India-only data processing, a customer's vendor audit rejects the
   managed chain, or you have about 5 customers and someone to operate it. The code does not change; it is a
   deployment-target change plus a data migration.
3. Never run it on a single server you manage yourself. If you want a "server" approach, use managed pieces (RDS, Fargate).

## 3. Steps to a first production release (Option A)

Order matters; each is a small piece of work. Nothing starts until you approve.

1. **Decide scope and market** (section 0) and answer the blocking questions (Q-054 data residency, Q-055 recovery
   targets, Q-056 e-signature and MFA policy).
2. **Domain and e-mail:** buy a domain, attach it to Vercel, verify it in Resend, set `EMAIL_FROM`.
3. **Production and validation environments:** two Vercel projects and two databases. Never real data in preview builds.
4. **Database hardening:** `verify-full` TLS, PITR on, daily dump to another provider/region, written **restore-test
   procedure**, first test done.
5. **Authentication:** MFA for signers and admins, lockout, session limits.
6. **Tenant onboarding and export tools:** create-company and offboard/export commands with tests.
7. **Monitoring:** error tracking, uptime checks, alerts on audit-chain failure and missed cron.
8. **Security review:** penetration test by an outside firm; fix findings.
9. **Validation package:** requirements, RTM, test evidence and release notes in a form a customer can attach to its own
   software validation; plus an installation/configuration record per customer.
10. **Legal and support:** terms, privacy policy, DPA (DPDP Act 2023), SLA, subprocessor list, support address and hours.
11. **Pilot** with Reach Global in the validation environment, then go live with a signed pilot agreement.

## 4. Do you need a website?

**Yes, but a separate, simple marketing website, not the application.** The application should stay behind sign-in.

| Page | Purpose |
|---|---|
| Home | One sentence on who it is for and the problem solved (paper SOPs, audit readiness) |
| Product tour | Screenshots from the user guide, a 3–5 minute recorded walkthrough |
| Modules | Documents, training, change, suppliers, NCR/CAPA, audits, complaints, recall, equipment, validation, production, design |
| Compliance and security | ISO 13485 clause map, e-signature and audit trail, tenant isolation, India hosting, backups, what is **not** claimed |
| Pricing or "Request a quote" | See section 5 |
| Book a demo | A form that e-mails you; nothing else |
| Legal | Terms, privacy policy, DPA |

**The demo:** keep a separate **sandbox tenant with fake data only**, reset on a schedule, with the "(demo)" banner. Never
show Reach Global's data or documents to other prospects (it is confidential). Give prospects a guided demo first and
sandbox logins second. The PDF user guide already works as a leave-behind.

**How to build it:** a simple static site (Webflow, Framer, or a small Next.js site) on its own domain. A few days of
work. It needs no database.

## 5. How to charge

### What the market charges (third-party figures, not quotes)
Search results, 2026. Treat them as ranges; vendors mostly do not publish prices.

- [Greenlight Guru](https://www.greenlight.guru/quality-pricing): eQMS packages from about **US$12,000 a year**. One estimate says
  [€24,000+ in the first year, extra users about €2,000 a year, 2–3 year commitments](https://openregulatory.com/articles/greenlight-guru-price).
- [Qualio](https://openregulatory.com/qualio-price/): estimated at about €25,000 a year and up, extra users about €1,200 a year
  (hearsay from customers, not official).
- [SimplerQMS](https://www.capterra.com/p/235957/SimplerQMS/pricing/): a starter plan of about US$17,500 a year (flat).
- [qmsWrapper](https://www.g2.com/products/qmswrapper/pricing): about US$6,000 a year for 10 users.
- [Matrix Quality](https://softwareconnect.com/roundups/best-medical-device-qms/): US$15 to US$125 per user per month depending on licence type, with a
  €10,000 minimum a year (one analysis).
- No Indian-rupee prices for a true medical-device eQMS were found; Indian competitors usually quote privately.
  Validation is a common extra cost that headline prices hide ([discussion](https://dev.to/priya_nair_ree/15user-for-an-eqms-what-actually-changes-for-small-medtech-teams-ac3)).

### Recommendation: annual subscription plus one-time onboarding, not a lump sum
- **A lump sum for the software is risky for you.** You carry hosting, support, bug fixes, regulatory changes and
  re-validation for years. A one-time fee leaves that unfunded. If a customer insists on a one-time licence, charge
  it together with a **mandatory annual maintenance and hosting fee**, since hosting is not optional.
- **Subscription** (billed yearly in advance, with a 2–3 year option at a discount) matches your ongoing costs and is
  what customers of this software expect.
- **One-time onboarding fee** for the work that really is one-off: setting up the company, importing existing SOPs,
  configuring roles and numbering, training the Quality team, and the installation/configuration record they need for
  their own validation.
- **Validation pack** as a paid item or an included tier: customers must still validate the system for their intended
  use (ISO 13485 4.1.6); you supply the evidence.
- **Price on a platform fee plus users or modules**, not users alone, because a small Quality team still needs all
  the modules, and the support effort per customer does not shrink with headcount.

### How to find the minimum price
1. **Your fixed costs** (section 2): about ₹15,000–40,000 a month on Option A. Add your own time and any support person.
2. **Marginal cost per extra customer** on the shared system is small (a little storage and e-mail, perhaps ₹1,000–3,000
   a month), so the real minimum is set by **support, onboarding and compliance effort**, not servers.
3. **Estimate hours per customer:** onboarding (say 40–80 hours), support (say 5–10 hours a month), validation help.
   Multiply by what your time is worth. That is the floor.
4. **Anchor to the market:** global tools start around US$6,000–17,500 a year for small teams. Indian buyers pay
   less, and a first customer is a design partner.

### A starting hypothesis (to test, not a fact)
Test these with 3–5 real conversations before publishing any price list.

| Item | Starting range (INR, excluding 18% GST) | Notes |
|---|---|---|
| Design-partner pilot (Reach Global) | Heavily discounted or free for a fixed pilot period | In return: a reference, feedback, and a signed pilot agreement. **Put it in writing**; free work becomes expected otherwise |
| Platform subscription, small company (about 10–15 users, core modules) | ₹3–5 lakh a year | Roughly a third to half of the global entry prices |
| Platform subscription, standard (about 30–50 users, all modules) | ₹6–10 lakh a year | |
| Extra users | A per-user yearly fee, or a step-up tier | Avoid per-user pricing as the main driver |
| Onboarding | ₹1–2.5 lakh one-time | Larger if there are many legacy SOPs to import |
| Validation pack | Included in the standard tier or ₹50,000–1 lakh | |

**Practical floor:** do not sign a recurring contract below roughly **₹2.5–3 lakh a year (about ₹20,000–25,000 a
month)**. Below that, support and compliance effort exceed revenue unless the customer is a deliberate reference.
Give discounts as **time-limited** or for longer terms, never by cutting the platform fee below the floor.
At about ₹5 lakh a year per customer, **about 6–10 customers cover the fixed platform costs and a part-time support
person**; the exact number depends on your own costs, so work it out with real figures.

### Contract points to settle with a lawyer
Master agreement and order form; service levels; data-processing agreement; liability cap; ownership of customer data;
data export and exit assistance (the system keeps records retrievable for the retention period, so a terminated
customer needs an export); who pays for the customer's validation work; GST invoicing; price-change clause; and a clause
that the product is a tool, not regulatory advice.

## 6. What to ask the Head of Quality / advisors (add to the questions list)
- Is the target market medical-device makers, pharma, or both? (section 0)
- Which customer requirements apply: India-only processing, ISO 27001 or SOC 2 from the vendor, an on-site vendor audit?
- Would Reach Global act as a paid pilot or a free design partner, and for how long?
- What would a company like Reach Global expect to pay per year for a validated paperless QMS?

## 7. Open decisions
| # | Decision | Who |
|---|---|---|
| 1 | Target market (device or pharma) | Owner + Head of Quality |
| 2 | Hosting path: A now, B later; or B from the start | Owner |
| 3 | Data residency (Q-054) and recovery targets (Q-055) | Regulatory / Legal, Head of Quality + IT |
| 4 | MFA and e-signature policy (Q-056) | Head of Quality |
| 5 | Price model and the floor | Owner, after customer conversations |
| 6 | Pilot terms with Reach Global | Owner + Reach Global |
| 7 | Marketing site and sandbox demo | Owner |

## 8. Sources
Search results of 2026-12-02. Third-party estimates; confirm with the vendors.
- Greenlight Guru pricing: https://www.greenlight.guru/quality-pricing
- OpenRegulatory price notes: https://openregulatory.com/articles/greenlight-guru-price, https://openregulatory.com/qualio-price/
- SimplerQMS on Capterra: https://www.capterra.com/p/235957/SimplerQMS/pricing/
- qmsWrapper on G2: https://www.g2.com/products/qmswrapper/pricing
- Medical-device QMS roundup: https://softwareconnect.com/roundups/best-medical-device-qms/
- RDS `db.t4g.medium` (Mumbai) third-party price: https://sparecores.com/database/aws/db.t4g.medium
- AWS RDS PostgreSQL pricing: https://aws.amazon.com/rds/postgresql/pricing/
