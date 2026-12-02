-- Unlink: an unlinked version stays the most recently applied version for its
-- months but contributes no figures, so those months read as if nothing was uploaded.
-- Applying the version again re-links it.
ALTER TABLE profit_loss_import_versions ADD COLUMN unlinked_at timestamptz;
ALTER TABLE balance_sheet_import_versions ADD COLUMN unlinked_at timestamptz;
ALTER TABLE budget_import_versions ADD COLUMN unlinked_at timestamptz;
