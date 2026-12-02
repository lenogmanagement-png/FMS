-- Uploaded statement figures keep their account codes as plain text so that an
-- unlinked upload version survives a Chart of Accounts reset. Codes are checked
-- against the current chart again whenever a version is applied.
ALTER TABLE profit_loss_import_values DROP CONSTRAINT IF EXISTS profit_loss_import_values_account_code_fkey;
ALTER TABLE balance_sheet_import_values DROP CONSTRAINT IF EXISTS balance_sheet_import_values_account_code_fkey;
ALTER TABLE budget_import_values DROP CONSTRAINT IF EXISTS budget_import_values_account_code_fkey;
