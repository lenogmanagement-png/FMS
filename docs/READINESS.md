# Scope, limitations and production readiness

## Release assessment

This implementation is a working multi-company financial application with a tested accounting foundation and persisted operational workflows. It is **not the completed master specification and is not certified production-ready**. Passing the included tests does not establish Malaysian statutory compliance or replace independent accountant/security review.

No external authority submissions are enabled. MyInvois is Not Connected. Bank files are imported; no bank API or actual bank-transfer initiation is implied.

## Implemented scope and remaining work

| Area             | Available now                                                                                                   | Remaining requirements                                                                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Companies        | Separate ledgers, CRUD profiles, permissions, group management view                                             | Company logos, configurable document series, verified corporate particulars                                                                                                                        |
| Authentication   | Password hashes, hashed persistent session tokens, role/company checks, secure production cookies, rate limits  | MFA, SSO, password reset/rotation, session/device administration, custom role permissions and expiry-based delegation                                                                              |
| Approvals        | Separate maker and independent director/admin approval, histories, budget approval                              | Full amount/department/type authority matrices, finance verification stage, configurable approval chains and custom roles                                                                          |
| Accounting       | Balanced atomic journals, deferred checks, immutable entries, exact decimals, locks, unpaid-document reversals  | Recurring/accrual/prepayment schedules, automatic year-end closing, controlled multi-allocation corrections, accountant-approved mapping configuration                                             |
| AR/AP            | Single-account invoices, PDFs, approvals/posting, partial settlement, aging                                     | Multi-line invoice entry, credit/debit/refund notes, advances, retention, certified progress claims and full contract billing                                                                      |
| Banking          | Default company bank mapping, CSV/.xlsx preview/import, duplicates, matching and item locking                   | Multi-bank configuration UI/payment account selection, transfers, statement opening/closing balance certification, richer bank-format column mapping and duplicate keys                            |
| OPEX/payroll     | Ledger OPEX, summarized HM/FTE/ICS imports to draft expenses, recurring register                                | Automatic recurring scheduling, payroll liability/control reconciliation and HRMS API                                                                                                              |
| Budgets/forecast | Annual account budgets, approvals, posted actuals, net open PO commitments, assumption scenarios                | Monthly allocation/revisions, dimension-complete approval policy, automated 30/60/90-day and 12-month forecasts                                                                                    |
| Projects         | Contract/budget, cost/revenue/collection distinction, profitability, commitments, editable forecast to complete | Certified milestones, variations, configurable MFRS/MPERS revenue recognition, WIP, retention and cost-to-complete approval                                                                        |
| Procurement      | Approved commitments, partial amount receipts, PO-linked amount matching at posting                             | Item quantity/unit-price/tax matching, amendments, requisitions, procurement-receipt approvals and vendor selection controls                                                                       |
| Assets           | Saved register; independent cash capitalisation and straight-line monthly depreciation drafts with cost cap     | Non-cash capitalization, transfers, disposal/write-off, residual value and reducing-balance schedules, separate capital allowances                                                                 |
| Treasury         | Actual cash movement trend, outstanding AR/AP and bank-facility register                                        | Interest accrual, maturity automation, funding-cost attribution, forecast scenarios with cash assumptions                                                                                          |
| Tax              | Effective-dated classifications, explicit confirmation, tax control postings and transaction support report     | Full industry/special-area classification engine, SST-02 preparation, corporate tax instalment tracking, policy/accountant sign-off                                                                |
| MyInvois         | Clear local-vs-validated distinction, official API references, live-disabled readiness view                     | Encrypted credentials, signed compliant UBL payloads, TIN checks, sandbox/production adapter, retries/idempotency, submission/validation/cancel/reject/refund state machine, authority UUID and QR |
| Intercompany     | Expense-on-behalf requests, both company approvals, atomic journals, matched balance elimination worksheet      | Loans, service billing, settlements, paired corrections, transfer-pricing and tax policy review                                                                                                    |
| Consolidation    | Authorized management aggregation and matched due-from/due-to elimination schedule                              | Ownership/acquisition/FX/reserve models, formal consolidation journals and accountant-approved consolidated statements                                                                             |
| Reporting        | Twenty actual ledger/operational schedules and real PDF/Excel/CSV exports                                       | All requested analytical charts, fully configurable dimensions, company-specific fiscal calendars, historical subledger reversal-as-of handling and professional statutory statement templates     |
| Reconciliation   | Workflow/status register and supporting source-document attachments; actual bank matching                       | Automated AP/AR/payroll/tax/asset control tie-outs, reconciliation-specific attachments/comments, full statement certification                                                                     |
| Master/imports   | Customers/suppliers/accounts/projects, previews/mapping/errors/history, safe unused-record rollback             | All remaining master types, templates, bank/payroll error report downloads and integration APIs                                                                                                    |

Draft editing after creation is not currently exposed; rejected or incorrect drafts should be recreated. Posted accounting corrections use the controlled reversal route, subject to its safeguards. Financial reports currently use a calendar year even though company year-end particulars are stored. Backdated reversal history in operational aging is not yet a complete bitemporal subledger.

## Security and deployment checklist

- [x] Server company authorization and composite financial references.
- [x] Password hashing and high-entropy hashed session tokens.
- [x] HttpOnly/SameSite cookies, Secure flag in production, origin checks on authenticated mutations.
- [x] Zod input checks, parameterized SQL values, decimal money and PostgreSQL constraints.
- [x] Maker-checker rejection, immutable posted journals/source records, atomic posting audit.
- [x] Authentication/API rate limits and attachment access checks.
- [x] Known demo identities blocked when demo mode is off; production companies excluded from fictional demo datasets.
- [x] Tested logical PostgreSQL restore into a disposable database.
- [x] TypeScript checking, automated core financial/API and browser tests, production build.
- [ ] Independent penetration/security review and deployment-specific HTTPS/session tests.
- [ ] Separate migration/runtime database roles, least-privilege grants and DBA policy for direct SQL.
- [ ] Private encrypted persistent file storage, MIME/extension allowlists, malware scanning, retention/legal holds and synchronized backup verification.
- [ ] Managed database encryption/TLS, backup encryption/PITR, full file restore test and disaster recovery objectives.
- [ ] Session/password lifecycle, optional MFA, user-level authority matrix, segregation-of-duties sign-off.
- [ ] Secrets/KMS provider for future authority credentials; credential rotation and access logging.
- [ ] Resolve/triage remaining moderate dependency advisories (ExcelJS transitive minimatch/uuid families); dependency scan has no high/critical findings at verification.
- [ ] Financial policy, fiscal-year, tax classification, retention/privacy and MFRS/MPERS review by qualified Malaysian advisers.
- [ ] Production load/concurrency/availability testing, monitoring, alerting and rollback rehearsal.
- [ ] External sandbox validation and explicit production release approval before statutory integration.

## Official reference sources

- [LHDN MyInvois API specifications](https://sdk.myinvois.hasil.gov.my/einvoicingapi/)
- [LHDN document submission specification](https://sdk.myinvois.hasil.gov.my/einvoicingapi/02-submit-documents/)
- [Royal Malaysian Customs service tax policies](https://mysst.customs.gov.my/service-tax-policy/)
- [RMCD service-tax scope FAQ](https://mysst.customs.gov.my/faq-expansion-of-service-tax-scope-2025/)

These sources establish the integration reference points. This release does not encode unverified current statutory rates, apply automatic special-area exemptions, calculate final corporate income tax from accounting profit or claim a validated e-Invoice.
