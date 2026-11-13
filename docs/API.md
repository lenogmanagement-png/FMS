# REST API reference

Base: `/api`. JSON requests/responses, except multipart imports/attachments and downloadable reports. Authentication uses the HttpOnly `lfms_session` cookie. All company-scoped routes require `?company=<id>`; company omission defaults to 1 and does not bypass authorization. Supported read endpoints accept `company=all` only for management; mutations require a single entity. Access denial is HTTP 403, missing session 401, invalid financial state/input 400. Errors return `{ "error": "description" }`; import validation additionally returns row-level `errors`.

Money values should be passed as decimal **strings**, for example `"10000.25"`. Accounting dates are ISO `YYYY-MM-DD`; UI date display is DD/MM/YYYY. All amounts are MYR. There is no currency-selection API.

## Authentication and setup

| Method     | Route               | Behavior                                                                                   |
| ---------- | ------------------- | ------------------------------------------------------------------------------------------ |
| POST       | `/auth/login`       | `{email,password}`; secure password verification and persistent expiring session           |
| POST       | `/auth/demo`        | Development/demo-only management login; rejected with demo mode disabled                   |
| POST       | `/auth/logout`      | Revokes current session                                                                    |
| GET        | `/me`               | Current identity, role, demo state and timezone                                            |
| GET / POST | `/companies`        | Accessible active companies / create `{code,name,short_name}` with separate COA and access |
| PATCH      | `/companies/:id`    | Management edits verified profile fields, year-end and active state                        |
| GET / POST | `/users`            | Management lists identities / creates user with role and company access                    |
| POST       | `/users/:id/access` | `{allowed:boolean}` grants/revokes selected-company access, logged                         |

## Master records and documents

| Method     | Route                        | Behavior                                                                                                  |
| ---------- | ---------------------------- | --------------------------------------------------------------------------------------------------------- |
| GET / POST | `/accounts`                  | Scoped accounts / create `{code,name,type}`                                                               |
| PATCH      | `/accounts/:id`              | `{name,parent_code,active}`; validates classification and prevents hierarchy cycles                       |
| GET / POST | `/counterparties`            | Optional `kind=customer                                                                                   | supplier`; create name, code, kind, contact, particulars and terms |
| PATCH      | `/counterparties/:id`        | Update profile/terms/active state                                                                         |
| GET / POST | `/projects`                  | Ledger profitability / create contract, budget and manager                                                |
| PATCH      | `/projects/:id`              | Update plan, forecast cost to complete and project status                                                 |
| GET        | `/documents`                 | Registers with party, project, prepared-by, settled and outstanding values; optional `kind`, `from`, `to` |
| POST       | `/documents`                 | Creates a draft; fields described below                                                                   |
| POST       | `/documents/:id/submit`      | Draft → Pending approval                                                                                  |
| POST       | `/documents/:id/approve`     | Independent management approval                                                                           |
| POST       | `/documents/:id/reject`      | Independent management rejection                                                                          |
| POST       | `/documents/:id/post`        | Atomic balanced posting of approved source document                                                       |
| POST       | `/documents/:id/pay`         | `{reference,date,amount}`; atomic full/partial receipt/payment allocation and posting                     |
| GET        | `/documents/:id/pdf`         | Real local invoice/document PDF; not an LHDN validation claim                                             |
| POST / GET | `/documents/:id/attachments` | Multipart `file` upload / accessible attachment metadata                                                  |
| GET        | `/attachments/:id`           | Authorized attachment download                                                                            |
| GET        | `/ledger`                    | Posted lines; optional `from`, `to`                                                                       |
| POST       | `/journals/:id/reverse`      | `{date}`; management-controlled reversal with source/payment/intercompany safeguards                      |

Create-document body:

```json
{
  "kind": "sales",
  "reference": "LSB-INV-0001",
  "party_id": 1,
  "project_id": null,
  "date": "2026-11-03",
  "due_date": "2026-12-03",
  "description": "Fictional service billing",
  "amount": "20000.00",
  "account_code": "4100",
  "department": "Operations",
  "tax_code_id": null,
  "tax_confirmed": true
}
```

`kind` supports sales, purchase, expense, journal and purchase_order. Manual journals use `lines: [{code,debit,credit}, ...]`. A PO-linked purchase uses `purchase_order_id`. The account, counterparty, project and tax code must belong to the company. Selected tax classifications must be effective on the accounting date and explicitly confirmed. Drafts do not affect financial statements.

## Financial operations and reporting

| Method     | Route                       | Behavior                                                                                     |
| ---------- | --------------------------- | -------------------------------------------------------------------------------------------- |
| GET        | `/dashboard`                | Posted ledger KPIs, monthly activity, OPEX, aging and company comparison; `year`, `month`    |
| GET / POST | `/budgets`                  | Account budget actual/commitments / create a draft budget                                    |
| POST       | `/budgets/:id/approve`      | Independent approval                                                                         |
| GET        | `/procurement`              | Approved PO value, received, invoiced, unbilled and remaining commitments                    |
| POST       | `/procurement/:id/receive`  | `{reference,date,amount}`; partial amount-based receipt capped to PO                         |
| GET        | `/banking`                  | Mapped bank balances and statement transactions                                              |
| POST       | `/banking/import`           | Multipart file, `confirm=false` preview then `confirm=true`; date/description/amount columns |
| GET        | `/payments`                 | Recorded allocations available for matching                                                  |
| POST       | `/banking/:id/match`        | `{payment_id}`; validates company, amount, sign and unique allocation                        |
| POST       | `/banking/lock`             | Management lock after all statement items match                                              |
| GET / POST | `/resources/:module`        | Saved operational registers; names/references/amounts/details; never automatic GL posting    |
| POST       | `/resources/:id/transition` | Controlled status progression; independent approval/locking                                  |
| POST       | `/assets/:id/capitalize`    | `{month:"YYYY-MM"}` generates cash capitalisation journal draft                              |
| POST       | `/assets/:id/depreciation`  | `{month:"YYYY-MM"}` generates reviewed straight-line journal draft                           |
| GET / POST | `/intercompany`             | Paired-company expense-on-behalf requests                                                    |
| POST       | `/intercompany/:id/approve` | Approves selected side; posts both sides atomically after both approvals                     |
| GET / POST | `/tax`                      | Integration readiness and effective tax codes / management adds classification               |
| GET / POST | `/periods`                  | Period locks / management `{month,locked}`                                                   |
| GET        | `/audit`                    | Authorized immutable financial audit history                                                 |
| GET        | `/reports`                  | `{title,columns,rows,notes,period}` for the selected `report`, `year`, `month`               |
| GET        | `/export`                   | Same report as `format=pdf                                                                   | xlsx | csv` with company, date, currency and accounting-basis headings |

Report names are listed in the Financial Reports UI. Source schedules document their basis. Group Management Report presents matched intercompany balance elimination amounts; it does not assert formal consolidation.

## Imports and demonstration management

| Method | Route                   | Behavior                                                                                                  |
| ------ | ----------------------- | --------------------------------------------------------------------------------------------------------- |
| GET    | `/imports`              | Selected company import history                                                                           |
| POST   | `/imports/:module`      | customers, suppliers, accounts, projects or payroll; multipart `file`, `confirm`, optional JSON `mapping` |
| POST   | `/imports/:id/rollback` | Atomic rollback only for unused master records and draft/rejected payroll documents                       |
| POST   | `/demo/archive`         | Management archives only assigned demo companies in the current scope, without deleting ledger history    |
| POST   | `/demo/restore`         | Restores assigned demo companies                                                                          |

Import required headers:

- Customers/suppliers: `code,name`; optional email,tin,ssm,terms.
- Accounts: `code,name,type` (asset/liability/equity/revenue/cost/expense).
- Projects: `code,name,contract_value,budget`; optional customer,manager.
- Payroll summary: `category,department,period,amount`; category HM/FTE/ICS, period YYYY-MM.

Column mapping is an object from expected target to file header, for example `{"name":"Company Name","code":"Customer Number"}`. Preview returns validated records, row count and source headers. Errors contain row numbers and validation messages; nothing is committed when validation fails. Confirmation skips existing company codes and persists a batch history. Payroll confirmation aggregates summaries and creates drafts requiring separate approval/posting.
