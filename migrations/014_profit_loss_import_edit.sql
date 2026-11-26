-- A version can be edited: a company's statement in the version can be replaced
-- with a new file, or a new company's statement added, keeping the version number.
ALTER TABLE profit_loss_import_versions ADD COLUMN edited_at timestamptz;
ALTER TABLE profit_loss_import_versions ADD COLUMN edited_by integer REFERENCES users(id);
