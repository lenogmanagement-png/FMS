-- A version can be re-applied later. The version applied most recently wins
-- for each company/month; newer uploads stay in the list.
ALTER TABLE profit_loss_import_versions ADD COLUMN applied_at timestamptz NOT NULL DEFAULT now();
UPDATE profit_loss_import_versions SET applied_at=created_at;
