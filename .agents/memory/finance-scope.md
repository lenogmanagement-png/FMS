---
name: User-defined Finance category
description: Scope of the separately requested Finance module
---
Finance is a user-defined category. The user will specify its sub-modules separately.

**Why:** The user asked for a new category called “Finance” as their own preference, after seeing the existing suggested modules.

**How to apply:** Do not assume that existing accounting modules should be moved into Finance or invent its sub-modules without the user's requirements.

Finance's “Budget” is a separate sub-module directly below Balance Sheet.

**Why:** The user requested Budget in the user-defined Finance category, not a replacement for the existing Budgeting & Forecasting module.

**How to apply:** Keep both modules separate; budget-entry and calculation requirements have not yet been specified for Finance → Budget.

Profit and Loss uses these account categories in this exact order: Sales, Sales Adjustment, Cost of Goods Sold, Other Income, Expenses, Tax.

**Why:** The user explicitly specified this category selection and order.

**How to apply:** Reflect the selected company's Chart of Accounts category assignments. Do not substitute ledger classifications for these categories or infer additional financial formulas from this category-only request.

By default, Profit and Loss shows twelve calendar-month columns, January through December, based on the selected year.

**Why:** The user requested twelve monthly columns tied to year selection.

**How to apply:** Keep the full year's columns visible through horizontal scrolling; a selected dashboard month must not shorten this report. Monthly figures now come from each company's posted ledger, never another company's balances.

Fiscal Year mode ignores and disables Financial Year selection and uses the selected company's year-end setting.

**Why:** The user explicitly asked for company-specific fiscal reporting independent of the Financial Year field.

**How to apply:** Use the fiscal year containing today's Malaysia date, show its actual date range and month labels, and retain this mode when switching companies. Turning it off restores the previously selected calendar year. Fiscal mode must not change the saved company year-end.

In Companies, Financial Year End displays `mmm yyyy` using the current calendar year, not the fiscal ending year.

**Why:** The user explicitly chose “Current calendar year” when asked which year to display.

**How to apply:** This is display formatting only. Retain the saved annual day/month for editing and fiscal-period calculations, even when a company's current fiscal year ends in the following year.

Profit and Loss has Expand/Collapse all and Include zero controls beside Financial year. Include zero starts checked.

**Why:** The user asked to show/hide child accounts globally and optionally omit zero-value rows.

**How to apply:** A row is zero only when every month's balance is zero, not when the year's sum is zero. Keep ancestor headings necessary to navigate non-zero children whose balances offset; suppress zero subtotal rows. Filtering changes display only, never financial calculations.

Profit and Loss includes “Total Sales” after Sales and “Total Sales Adjustment” after Sales Adjustment, summed separately for each month of the selected year.

**Why:** The user requested subtotals for all accounts in each of these categories. Parent display balances include descendants, so summing displayed parent and child balances would double-count.

**How to apply:** Sum each category's direct postings once, including postings directly to parents. Keep Sales and Sales Adjustment separate, preserve amount signs, and retain each subtotal when its category is collapsed.

Show “TOTAL SALES AND ADJUSTMENTS” immediately below “Total Sales Adjustment”, calculated as Total Sales + Total Sales Adjustment.

**Why:** The user explicitly specified this combined total and formula.

**How to apply:** Add the signed monthly totals for the same company and year; negative adjustments reduce sales, not increase them.

Show “GROSS PROFIT” directly under “TOTAL COST OF GOODS SOLD”, calculated as TOTAL SALES AND ADJUSTMENTS minus TOTAL COST OF GOODS SOLD.

**Why:** The user specified this formula and placement.

**How to apply:** Calculate each month for the selected company/year, preserving losses as negative values. Other Income, Expenses and Tax are not included in gross profit.

Show “NET PROFIT BEFORE TAX” directly below “TOTAL EXPENSE”, calculated as Gross Profit + Total Other Income − Total Expense.

**Why:** The user clarified this placement and formula, superseding their earlier request to put it after Tax.

**How to apply:** Use signed monthly totals for the selected company/year. Do not deduct tax or count nested parent totals twice.

Show “NET PROFIT AFTER TAX” immediately below “TOTAL TAX”, calculated as NET PROFIT BEFORE TAX minus TOTAL TAX.

**Why:** The user explicitly specified this formula and placement.

**How to apply:** Subtract signed monthly tax totals for the same company/year, preserving losses and tax credits.

Profit and Loss must show a total for every parent account, including nested parents, not only the individually requested Operations and Trading subtotals.

**Why:** The user expanded the requirement to all parent accounts, summing their child account values.

**How to apply:** Retain the previously requested subtotal labels. Use each branch's monthly rollup once, excluding siblings and similarly named accounts in other branches. Keep inner totals before outer totals; do not sum subtotal rows again. Newly added parent accounts should receive totals automatically.

Balance Sheet uses: Current Asset, Non-Current Asset, Other Asset, Current Liability, Non-Current Liability, Capital, Retained Earnings, in that order.

**Why:** The user explicitly specified these headings. “Other Asset” refers to the existing “Other Assets” category, not a separate classification.

**How to apply:** Preserve existing Other Assets assignments while displaying the singular heading on Balance Sheet. Non-Current Liability is its own category, not a posting account.

Profit and Loss figures can be imported from AutoCount "Profit and Loss Statement" Excel exports through one general import button above the company tabs.

**Why:** The user asked to upload AutoCount extracts for several companies in one upload version transaction. The export contains no company name, so each file/sheet is assigned to a company in the preview.

**How to apply:** One confirmed upload = one version across companies. For each company/calendar month, the most recently *applied* version wins over other imports and the ledger; confirming applies a version, and the user can re-apply an older version from the Upload versions list while newer versions stay listed (never deleted). Store each account's own amount (AutoCount parent rows minus direct children) and negate Sales Adjustment rows (AutoCount shows them as positive deductions). M-T-D means the month after the latest dated column unless the user changes it. The preview must reconcile against AutoCount's NET SALES / GROSS PROFIT / NET PROFIT rows. Never import into the user's real company data during testing without cleaning it up; audit_logs are immutable.

Editing a version (user request 2026-11-26) changes it in place and keeps its number: re-uploading a company's file replaces that company's months in the version; a new company's file adds it. Companies without a new file keep their figures, and editing doesn't change applied_at. **Why:** the user asked for an Edit button to "replace or upload a new file" on a version.

Company financial year end is chosen as month + year in the company Edit form (no day; stored as last day of month DD/MM plus a saved year). A saved year pins the fiscal year in reports; companies without a saved year roll forward from today. **Why:** user chose "Save and use the year" (2026-11-26).

Upload versions can have an optional user-chosen name (set on Upload, editable via Edit); everywhere a version is shown, display the name, falling back to "Version N". The number stays the permanent identifier.

Balance Sheet and Budget have their own imports with the same workflow as Profit and Loss (preview, company per file, blocked on invalid lines, named versions, edit/apply), each with separate version numbering (user request 2026-11-26).
- Balance Sheet: AutoCount export has one undated "This Year / Balance" column, so the user picks the "as at" month. Figures are month-end balances: quarter/year columns show the latest month with figures, never a sum, and there is no Total column. Months without an import show 0.00 on screen (user request 2026-11-27); the API still returns null so quarter/year columns can pick the latest imported month. No ledger fallback. AutoCount's uncoded PROFIT/(LOSS) row is stored per period and shown as a row under Retained Earnings.
- Budget is ONE consolidated group budget, not per company (user correction 2026-11-27): no company tabs, one upload row, stored under company 0, only management can import.
- Budget file: the user's own flat file ("Acc. Code" column, unlabelled description, one Excel-date column per month). Amounts are each account's own figure; Sales Adjustment is negated like the P&L import. No ledger fallback.
**Why:** the user asked for imports "with the same logic as Profit and Loss" and supplied these sample layouts.

Unlink (Profit and Loss upload versions, user request 2026-12-02): unlinking immediately makes the version's company-months read as if no file was uploaded (zero, since there is no ledger data), even if an older version covers the same months. The version and its files are kept; Apply re-links it. Unlink is now offered on Balance Sheet and Budget too (2026-12-02), because unlinking frees the chart for a reset.
**Why:** the user asked for "resets everything to zero as if there was no file uploaded".

Chart of Accounts Reset (user request 2026-12-02): Reset is disabled while any upload version (P&L, BS, Budget) is still linked and the latest applied version for at least one company-month. Once everything is unlinked, Reset is allowed. Import values keep account codes as plain text (no foreign key), so unlinked versions survive a reset. Apply re-checks every code against the current chart and its report categories, using the same rules as a new upload.
Reset keeps the demo ledger's accounts and their parents (journals, documents, bank accounts, ledger budgets use them). Deleting them would mean deleting ledger records, so they stay.
**Why:** the user wants to reset and re-upload the chart after unlinking, and re-applied files must be validated like new uploads.

Fiscal Year dropdown (P&L and BS): when Fiscal Year is ticked, a separate "Fiscal year" select appears. FY N means the fiscal year ending in calendar year N. A period row always sits above the table so the table does not jump.
