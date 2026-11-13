# Finance user guide

All accounting amounts use MYR. Display dates use DD/MM/YYYY; user-facing timestamps use Asia/Kuala_Lumpur. Demo transactions are fictional and must not be used for statutory filings.

## Company and reporting period

Choose the legal entity in the top bar before preparing any record. Management can choose All Companies — Group View. Group totals aggregate only authorized companies. Creation requires an individual company. The dashboard and reports use financial-year-to-selected-month data; the current reporting calendar is January–December. The document register and general ledger use the same date period. Master records, workflow queues and live operating registers have their own operational scope.

## Customer billing and collections

1. Add a customer in Master Data, including terms and available verified particulars.
2. In Accounts Receivable, create an invoice, choose a revenue account, customer and optional project, review the effective tax classification and explicitly confirm treatment.
3. Save the draft, open its reference and submit for approval.
4. An independent authorized management user approves it. In the demonstration workspace, prepare using finance@lenog.demo and approve using director@lenog.demo. Both use the documented demo password.
5. Open the approved record and post. LFMS debits receivables and credits revenue plus the configured tax liability where applicable.
6. Download the PDF from the document. It is a local invoice and explicitly says it has not been validated by LHDN.
7. Record a full or partial receipt. The system posts bank/receivables entries and updates that invoice's outstanding allocation.
8. Import and match the bank statement, then review aging and ledger-derived reports.

## Suppliers, procurement and OPEX

Supplier invoices debit their expense/asset account and credit AP; payment debits AP and credits the mapped default bank account. SST on purchases is included in the allocated cost in this release; treatment must be reviewed by the accountant, and no input-tax-credit mechanism is assumed.

For a PO-linked invoice, first create and independently approve a purchase order. Procurement → Receive service records partial received value. Link the supplier invoice to the PO. Posting rejects a different supplier, an excess over the approved order, or an excess over cumulatively received value. The matching control is **amount-based**, not item quantity/unit-price matching.

Expenses follow the same draft, independent approval, GL posting and payment flow. Approved posted expenses update the OPEX dashboard and budget actuals. Open POs remain commitments and do not create premature GL expense.

Payroll import accepts summarized category (HM/FTE/ICS), department, period (YYYY-MM), amount columns. Preview aggregates repeated categories in the same department and month. Confirmation creates draft payroll expenses; it does not post or pay them. Do not upload individual confidential pay details.

## Bank reconciliation

CSV and .xlsx statements require `date`, `description`, `amount` headers, with ISO dates and signed amounts. Preview before confirming. Exact fingerprints prevent repeat imports; legitimate indistinguishable same-day entries may need distinct bank descriptions/references. A recorded payment/receipt must match both amount and direction and can be allocated to only one statement line. Unmatched items never automatically post GL entries. All statement items must be resolved before management can lock reconciliation. This is item matching, not yet a complete opening/closing statement certification process.

## Budgets and projects

Create an annual account/department budget; independent management approval makes it approved. Budget actuals derive from posted ledger entries. The reporting centre also provides approved PO commitments. Project cards distinguish contract value, invoiced value, recognized revenue, direct cost, commitments and cash collection. Edit the project to update forecast cost to complete. Automatic progress certification, WIP revenue recognition and variations are not implemented.

## Assets

Add an asset register record with cost, useful life in months and Straight line method. Capitalise generates a cash-acquisition journal draft; independently approve and post it before generating depreciation. Depreciate generates one draft journal per asset/month, using cost divided by useful life and capped to remaining cost at posting. Review and approve every journal. Tax capital allowances, asset disposal, transfer and reducing-balance scheduling require further implementation.

## Intercompany

Create an expense-on-behalf request in the paying company and select the beneficiary. An independent manager approves in both company contexts. Only then do both balanced journals commit. View the intercompany report in group scope for the matched balance elimination worksheet. It does not remove company entries or constitute a formal statutory consolidation. Loan, service-billing and settlement workflows are not yet supported.

## Imports, controls and reports

Master imports support customers, suppliers, accounts and projects. Use documented column headers, or provide a target-field-to-source-header JSON mapping. Preview validates every row; exact reference duplicates are skipped. Import history permits rollback only while imported records are unused and payroll documents remain unsubmitted/unposted. Database references prevent rollback from erasing used master records.

Reconciliation records progress through review, adjustment, verification, independent approval and locking. Attach supporting files to financial documents. Global search (Ctrl/Cmd+K) searches the selected company's document period. Financial tables support sorting, pagination and record search where shown.

Reports export real Excel workbooks, CSV and PDF. P&L, balance sheet and trial balance are based on posted journals. Counterparty, budget and other operational schedules explain their basis in report notes. A manual journal to AP/AR control accounts needs independent subledger reconciliation. Use controlled reversals to correct unpaid posted source documents; direct payment or intercompany reversal is intentionally blocked to protect allocations. More complex corrections require a reviewed adjustment and remain a documented functional gap.
