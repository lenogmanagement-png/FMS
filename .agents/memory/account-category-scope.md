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
