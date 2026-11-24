---
name: Chart of Accounts category meaning
description: User-defined categories are classification conditions, not accounts
---
The user specified that Chart of Accounts categories are “not an account to reflect but merely a category condition of the chart of account.”

**Why:** The user explicitly distinguishes category labels from ledger accounts.

**How to apply:** Never create posting accounts or ledger balances merely to register a category. Category assignment is metadata, separate from account types used by the accounting engine. Leave existing account assignments unchanged unless the user provides a mapping.

Categories must appear as heading rows in the Chart of Accounts table, with accounts underneath and an action to add an account under each category—not as a category column.

**Why:** The user explicitly corrected the column-based presentation.

**How to apply:** Preserve category grouping and preselect the category when creating an account from a category row. Category selection in an account form may still be used to assign or move accounts.

For workbook imports, “Account Type” means the user's category, not the accounting engine's asset/liability/equity/revenue/cost/expense classification.

**Why:** The user explicitly requests distribution by that column and review before import. Treating it as the engine type rejects valid category names.

**How to apply:** Preserve account codes and parent links, show category and ledger classification separately in preview, and save only after confirmation. Do not turn category headings into accounts unless they are actual coded account rows in the uploaded file.

Preserve foreign-currency labels as account metadata without implying foreign-exchange accounting.

**Why:** The supplied workbook contains foreign-currency accounts, while this project calculates its ledger in MYR. Converting amounts or introducing FX behavior would require separate requirements.

**How to apply:** Display this limitation in the import preview; never silently discard currency labels or convert values.

Accounts have a parent/child hierarchy within the category presentation. Follow the workbook's explicit “Parent Acc. No.” links; do not infer parentage from similar account codes or descriptions.

**Why:** The user wants children attached to their parents as specified in the upload. Similarly numbered accounts can be siblings rather than descendants.

**How to apply:** Keep categories as classification headings, preserve explicit account relationships, and resolve parent codes within the same company.

The Chart of Accounts is universal and shared with any company, not exclusive to LENOG SDN BHD.

**Why:** The user explicitly clarified that the uploaded chart must appear for all companies in Profit and Loss.

**How to apply:** Share account definitions and hierarchy; keep company transactions and financial figures separate. Preserve existing ledger links when changing from company-specific accounts.

Chart of Accounts reset requires a warning and double confirmation. Keep category definitions and make the deletion scope explicit.

**Why:** The user explicitly requested double confirmation for deleting all uploaded or created accounts. Resetting accounts is not permission to delete transactions, budgets or banking records.

**How to apply:** The user explicitly chose “Reset for all companies” for the universal chart. Use an all-company warning and double confirmation. Block the entire reset when any company's financial dependencies exist rather than cascade-delete or perform a partial reset.

Account-mutation tests must not rely on creating a disposable company for isolation.

**Why:** With a universal chart, creating or editing accounts for a test company changes the shared definitions for working companies too.

**How to apply:** Run mutating account/import/reset tests in an isolated database schema with rollback; use read-only browser checks against working companies.
