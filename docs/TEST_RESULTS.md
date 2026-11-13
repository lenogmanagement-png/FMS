# LFMS acceptance and test results

Verified **03/11/2026** in the provided PostgreSQL/Replit development workspace. All data used was fictional.

## Executed checks

| Check                                    | Result                | Evidence                                                                                                                                                                                                |
| ---------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TypeScript (`npm run check`)             | Passed                | No type errors                                                                                                                                                                                          |
| Vitest (`npm test`)                      | Passed                | **27 tests**, covering monetary arithmetic, auth/isolation, source posting, allocations, immutability, locks, reporting, procurement, depreciation, imports and concurrency                             |
| Playwright (`npm run test:e2e`)          | Passed                | **5 tests**: all navigation/company switch, invoice approval/posting/partial receipt, PDF/Excel export, tablet/mobile layout, import preview/confirmation/rollback                                      |
| Production build (`npm run build`)       | Passed                | Vite generates real production assets with separate query/chart bundles                                                                                                                                 |
| Production-mode verification             | Passed                | Built assets served; automatic demo login denied; demo credentials rejected; Secure/HttpOnly/SameSite session; new production company persisted; demo companies excluded and direct API access rejected |
| Process restart/persistence verification | Passed                | Same session remained valid, 510 LSB ledger lines remained unchanged, uploaded attachment metadata and exact file contents survived a real server process restart                                       |
| PostgreSQL backup/restore verification   | Passed                | Restored disposable database matched **1,085 journal entries**, **2,177 lines**, **6 attachment metadata records**, and **RM 0.00** ledger difference at the verification snapshot                      |
| Browser runtime/visual check             | Passed                | Dashboard populated from ledger, no page runtime errors; desktop, tablet and mobile verified                                                                                                            |
| Dependency audit                         | Failed readiness gate | No high/critical findings; nine moderate transitive advisories in the ExcelJS dependency family still need remediation/triage before production                                                         |

Backup snapshot counts are historical evidence, not hardcoded application totals. Additional demo/test activity and the later restart-verification attachment change the current database counts.

Reproducible sources: `tests/accounting.test.ts`, `tests/lfms.spec.ts`, `tests/production.mjs`, `tests/persistence.mjs`, `server/verify-backup.ts`. Production verification expects a separately started local production process on port 5001 with demo mode disabled. Restart verification targets the development watcher on port 5000. Browser tests use `CHROMIUM_PATH` if configured, an available Replit Chromium, or an installed Playwright browser.

## Mandatory acceptance matrix

The statuses below describe the tested implementation scope. A Passed row does not certify every related feature in the master specification.

| #   | Acceptance requirement                           | Status          | Result / limitation                                                                                                                                           |
| --- | ------------------------------------------------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Create a company and immediately switch          | Passed          | Empty separate ledger, own COA, access grant and immediate retrieval tested                                                                                   |
| 2   | Unauthorized company denied in UI/API            | Passed          | Backend 403 and restricted company lists; auditor and finance group-denial tests                                                                              |
| 3   | LSB transaction does not appear in LPS           | Passed          | Cross-company ledger isolation tested using separate test entities; UI LSB/LPS figures switch                                                                 |
| 4   | Supplier invoice creates balanced posting        | Passed          | Debit direct cost / credit AP verified                                                                                                                        |
| 5   | Payment reduces AP and bank                      | Passed          | RM 2,500 partial supplier payment verified exactly                                                                                                            |
| 6   | Customer invoice increases AR and revenue        | Passed          | RM 20,000 posting verified exactly                                                                                                                            |
| 7   | Partial receipt reduces correct invoice          | Passed          | RM 7,500 allocation and overpayment rejection; browser RM 400 receipt leaves RM 600.01                                                                        |
| 8   | Trial balance debit = credit                     | Passed          | Decimal equality and closing-balance report tested                                                                                                            |
| 9   | P&L and balance sheet reconcile to GL            | Passed          | Ledger activity and balance-sheet zero check including unclosed earnings; not statutory-policy certification                                                  |
| 10  | Posted journal cannot be silently edited/deleted | Passed          | Database rejects updates/deletes and appending lines; source documents and audit records protected                                                            |
| 11  | Period lock blocks unauthorized posting          | Passed          | Locked posting rejected; finance cannot reopen                                                                                                                |
| 12  | Duplicate invoice posting prevented              | Passed          | Unique company reference and source posting guard; no second journal                                                                                          |
| 13  | Bank matching identifies matched/unmatched       | Passed          | Preview imports, duplicates, signed exact match and remaining unmatched item tested                                                                           |
| 14  | Budget variance updates after expense posting    | Passed          | Approved RM 1,000 budget less RM 300 posted expense leaves RM 700                                                                                             |
| 15  | Project profitability updates after costs        | Passed          | RM 20,000 revenue and RM 10,000 direct costs reflected                                                                                                        |
| 16  | Intercompany entries balanced in both entities   | Passed          | No entries until both approvals; atomic paired RM 500 journals tested                                                                                         |
| 17  | Group intercompany eliminations                  | Passed          | Matched due-from/due-to elimination worksheet tested; formal consolidated statements **Not Implemented**                                                      |
| 18  | Effective-dated selected SST classification      | Passed          | Fictional test 8% × RM 123.45 = RM 9.88; explicit confirmation and date checks. Full statutory applicability review still required                            |
| 19  | Monetary displays use RM/two decimals            | Passed          | Shared formatting; exact decimal source values; chart axes use labelled compact scales                                                                        |
| 20  | PDF and Excel downloads work                     | Passed          | Actual `%PDF` and XLSX ZIP signatures, browser exports and numeric formatted workbook generation                                                              |
| 21  | Restart and production deployment                | Not Implemented | Local process restart and local production-mode checks passed. Hosted production deployment/security certification has not been performed                     |
| 22  | Financial data and attachments persist           | Passed          | PostgreSQL data/session and exact uploaded file survived process restart. Durable hosted file volume and full disaster recovery require deployment validation |
| 23  | Approval permissions enforced by backend         | Passed          | Role checks, independent creator/approver separation and independent budget approval tested                                                                   |
| 24  | Demo records excluded from production reporting  | Passed          | Production-mode test with access granted to a demo company still excluded its list and rejected its API; known demo identities disabled                       |
| 25  | Every module marked complete actually works      | Passed          | No module is labelled complete. Eighteen navigable persisted workspaces verified; advanced and register-only boundaries are explicitly documented             |

## External integration status

| Integration                             | Status                        | Remaining evidence                                                                                                                                |
| --------------------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| LHDN MyInvois                           | Requires External Integration | Company credentials, compliant signed payloads, TIN validation, sandbox certification, actual authority UUID/status and retry/cancel/reject flows |
| Statutory SST/corporate tax submissions | Requires External Integration | Accountant-approved rules and statutory filing implementation; no success is claimed                                                              |
| HRMS / OPEX systems                     | Requires External Integration | CSV/.xlsx payroll summaries work locally; authenticated APIs and production reconciliation contracts remain                                       |
| Bank APIs / actual transfer initiation  | Requires External Integration | Local statement import and matching work; no direct banking connection is represented                                                             |

Full functional gaps and production/security gates are in [READINESS.md](READINESS.md). This report deliberately distinguishes working accounting workflows from unimplemented advanced requirements.
