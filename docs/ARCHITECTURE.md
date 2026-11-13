# Architecture

LFMS uses React 19, TypeScript, TanStack Query, Recharts, Lucide icons and responsive CSS. Express 5 provides authenticated REST APIs. PostgreSQL is the authoritative data store, Drizzle exposes typed relational definitions, and versioned SQL migrations implement constraints that require explicit database control. ExcelJS and PDFKit produce actual downloadable files. Zod validates API and import inputs. Decimal.js handles monetary arithmetic; `numeric(20,2)` stores amounts. JavaScript number conversion is restricted to rendering, charting and numeric spreadsheet cells where applicable.

The UI is organized into the eighteen requested workspaces. A shared source-document model connects the accounting modules rather than maintaining independent ledgers. `sales_invoices`, `supplier_invoices`, `expenses`, `purchase_orders`, `customers`, `suppliers`, `fixed_assets`, `reconciliations`, `financial_years` and `integration_logs` are relational views over their authoritative normalized shared tables. These views are not independent sources of accounting truth. Some advanced operational registers use `resources` with typed module names and JSON details; fully normalized module-specific extensions remain a production follow-up.

```mermaid
erDiagram
  companies ||--o{ user_company_access : authorizes
  users ||--o{ user_company_access : receives
  users ||--o{ sessions : authenticates
  companies ||--o{ accounts : owns
  companies ||--o{ counterparties : owns
  companies ||--o{ projects : owns
  companies ||--o{ documents : owns
  counterparties ||--o{ documents : bills
  projects ||--o{ documents : allocates
  tax_codes ||--o{ documents : classifies
  documents ||--o| journal_entries : posts
  journal_entries ||--|{ journal_lines : balances
  accounts ||--o{ journal_lines : classifies
  documents ||--o{ payments : settles
  journal_entries ||--o| payments : records
  payments ||--o| bank_transactions : matches
  bank_accounts ||--o{ bank_transactions : contains
  documents ||--o{ attachments : supports
  documents ||--o{ purchase_receipts : receives
  resources ||--o{ depreciation_entries : schedules
  documents ||--o| depreciation_entries : reviews
  import_batches ||--o{ import_record_references : tracks
  import_batches ||--o{ payroll_summaries : summarizes
  companies ||--o{ budgets : plans
  companies ||--o{ accounting_periods : locks
  companies ||--o{ audit_logs : traces
  companies ||--o{ intercompany_transactions : participates
```

## Posting invariants

1. The server resolves permitted active legal entities from the authenticated session. Group access requires a management role, and its scope is only permitted entities. Every transaction API checks company access.
2. Company-owned references use composite foreign keys, including GL accounts, projects, parties, journals, payments, document attachments, bank matching, depreciation and intercompany ledger links.
3. Source documents remain drafts until submitted and independently approved. The creator cannot approve their own document. A posted PO is prohibited: approved POs are commitments.
4. Posting locks the document and company, checks the accounting month and generates every journal line in one PostgreSQL transaction. A unique source-document link and unique references make repeat posting fail.
5. Decimal debit and credit totals must agree. A deferred database trigger validates each new journal before commit. Check constraints prohibit negative or two-sided lines. New lines cannot be appended to committed journals.
6. Posted ledger rows cannot be updated or deleted. Audit entries for posting are created inside the financial transaction and are immutable.
7. A reversal produces opposite lines with a unique original-journal reference. Unpaid source documents become Reversed only when a real reversal exists. Direct reversal of allocation/payment journals and intercompany journals is blocked to prevent subledger divergence.
8. Invoice settlement locks the source document, sums allocations and rejects overpayment. Bank/control entries and the allocation record commit together.
9. Intercompany expense payments post to both legal entities atomically after approvals in each entity; neither company record is erased by the management elimination worksheet.

## Reporting basis

P&L uses posted revenue, cost and expense activity during the selected year-to-month period. Balance sheet uses posted balances through the reporting date and explicitly includes unclosed cumulative profit in equity. Trial balance shows debit/credit **closing balances**, not gross turnover. Cash flow classifies bank movements with mapped source accounts. Counterparty and tax schedules use posted documents and dated settlement allocations, so manual control-account journals must be reviewed separately against subledgers.

Company financial year-end is stored, but the reporting calendar currently uses January–December. No ownership model, acquisition accounting or accountant-approved consolidation policy is inferred. Group view is explicitly management aggregation; the intercompany report identifies matched due-from/due-to eliminations rather than claiming formal statutory consolidation.

## Persistence and environments

PostgreSQL persists independent of the application process. `uploads/` must live on a durable private volume; only authenticated download routes expose its contents. Database backups include attachment metadata; files require a separate synchronized backup. Production requires a separate database, HTTPS, a non-demo administrator and the readiness work documented in `READINESS.md`.
