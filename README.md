# LENOG Finance Management System

A running React/TypeScript application backed by Express and PostgreSQL. Accounting data is persisted in PostgreSQL; financial documents are persisted in an access-controlled uploads directory. There is no localStorage financial database.

## Run

In Replit, select **Run LFMS** in the Run-button dropdown and click **Run**. The workflow starts the server, applies pending database migrations automatically, and waits for the app on port 5000. Open **Preview** to use LFMS. Stop it with Replit’s **Stop** button. `DATABASE_URL` must be set in Replit Secrets.

To run from the Shell instead:

```sh
npm install
npm run dev
```

Open port **5000**. Configure `DATABASE_URL` through Replit Secrets or your host environment. Migrations run at startup; `npm run db:migrate` runs them independently. Development enables the fictional demonstration workspace unless `DEMO_MODE=false` is set.

Demo identities use the password **LenogDemo2026!**:

| Identity            | Role                                 |
| ------------------- | ------------------------------------ |
| director@lenog.demo | Management and independent approvals |
| finance@lenog.demo  | Preparation, posting and settlement  |
| auditor@lenog.demo  | Read-only, LSB only                  |

Development opens a clearly labelled demo management session. Use the avatar to sign out and switch users to exercise maker-checker controls. Production disables automatic demo login and rejects demo identities unless `DEMO_MODE=true` is explicitly configured.

## Implemented

- Four editable fictional company profiles, new-company setup, company switching, server-enforced access, and authorized group management aggregation.
- Company-specific chart of accounts and master records, including account hierarchy and editable customer/supplier profiles.
- Draft → submission → independent approval → posting for AR, AP, expenses and manual journals.
- Decimal accounting services, atomic balanced postings, immutable ledger and posted source records, duplicate protections, period locks and controlled reversals.
- Partial receipts/payments allocated to source invoices, bank statement preview/import/duplicate checks and exact matching.
- PO commitments and partial service/goods receipts with amount-based three-way matching before linked AP posting.
- Budgets with independent approval, ledger actuals, project profitability and editable forecast-to-complete amounts.
- Asset registers and reviewed cash capitalisation/straight-line depreciation journals.
- Intercompany expense-on-behalf requests requiring both entities' approvals and atomic paired journals; matched balance elimination worksheet.
- Twenty report schedules, including P&L, balance sheet, cash flow, trial balance, aging, budgets, projects and tax support schedules. PDF, numeric Excel and CSV exports.
- CSV/Excel master imports, optional column mapping, preview/validation/duplicates/history and transactional rollback of unused/unposted imports.
- HRMS summary imports grouped by HM/FTE/ICS, department and period; creates draft expense documents, without storing individual confidential pay details.
- Supporting-document uploads/downloads with company authorization, search, alerts and immutable financial posting audit records.
- MyInvois readiness screen explicitly marked **Not Connected**. No simulated statutory validation or live filing.

## Delivery status

**This is a working development release, not a production-readiness claim or completion of every requirement in the master specification.** Some advanced requirements remain unimplemented. The exact boundaries, acceptance evidence and security/deployment prerequisites are documented below.

- [Architecture and database relationships](docs/ARCHITECTURE.md)
- [Administrator and deployment guide](docs/ADMINISTRATOR.md)
- [Finance user guide](docs/FINANCE_GUIDE.md)
- [REST API reference](docs/API.md)
- [Acceptance and test results](docs/TEST_RESULTS.md)
- [Known limitations and production checklist](docs/READINESS.md)

## New user tutorial

A **Tutorial** button sits at the top left of the header on every page, and a one time "New to LFMS?" card offers the first lesson to anyone who has never finished one. Lessons run the real screens on dummy data held in the browser, so nothing a learner does is saved; the only record kept is which lessons each person has finished (`tutorial_progress`). Every step is checked before the lesson moves on, and the answer is shown after three wrong attempts. Lessons are in English and Bahasa Melayu.

Three layers keep real records safe while a lesson runs: the browser answers every `/api` call itself (`client/src/tutorial/sandbox.ts`), the `lfms_tutorial` cookie rides on every request, and the server refuses any write carrying that cookie (`server/tutorial.ts`). Exports and PDFs are switched off during a lesson.

There are 21 lessons: Basics; Finance (Profit and Loss, Balance Sheet and Budget, importing Profit and Loss and Balance Sheet from AutoCount); Workspace (Companies and Chart of Accounts); every Accounting & Finance module (General Ledger, Accounts Payable, Accounts Receivable, Banking & Reconciliation, Expenses & OPEX, Budgeting & Forecasting, Project Financials, Procurement & Commitments, Fixed Assets, Cash Flow & Treasury); and every Control & Reporting module (Taxation & Compliance, Intercompany, Financial Reports, Reconciliation Centre, Approval Management). System Administration, Master Data and the Chart of Accounts import and reset are not taught.

The import lessons give the learner practice files to download (`client/public/tutorial/`): AutoCount style Profit and Loss and Balance Sheet workbooks and a bank statement, all with dummy figures. The real imports refuse them, so they can never reach real figures. `npm run tutorial:practice-files` rebuilds them and checks each one with the real import parser; run it only when the DEMO chart or figures change. The dummy data loads only when a lesson starts, so LFMS itself does not get heavier.

Run `npm run test:tutorial` whenever a screen used by a lesson changes, and before publishing. It plays every lesson in a real browser, needs no database, and fails if a step cannot be completed or if any request reaches the network during a lesson. Every new lesson step needs one line in `scripts/test-tutorial.mjs`.

## Checks

With the application running against an isolated **demo/test** PostgreSQL database:

```sh
npm run check
npm test
npm run test:e2e
npm run test:tutorial
npm run build
npm run backup:verify
```

Integration tests create isolated test companies and deactivate them afterward, preserving immutable journals. Browser tests create clearly fictional records in the demo LSB company. They must never be run against business production data. `backup:verify` requires PostgreSQL client tools and temporary `CREATE DATABASE` permission; it restores into a disposable database, compares the ledger and drops the temporary database.

Production build/start:

```sh
npm run build
npm start
```

An initial administrator must be created explicitly for a clean production database; see the administrator guide.
