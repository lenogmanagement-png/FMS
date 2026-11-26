-- Optional user-chosen name for a Profit and Loss upload version (falls back to "Version N").
ALTER TABLE profit_loss_import_versions ADD COLUMN name text CHECK (char_length(name) <= 80);
