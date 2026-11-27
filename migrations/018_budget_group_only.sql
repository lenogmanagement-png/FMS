-- Budget is a single consolidated (group) budget, not a per-company one.
-- company_id 0 identifies the group; it is the only value allowed.
ALTER TABLE budget_import_periods DROP CONSTRAINT budget_import_periods_company_id_fkey;
ALTER TABLE budget_import_periods ADD CONSTRAINT budget_import_periods_group_only CHECK (company_id = 0);
