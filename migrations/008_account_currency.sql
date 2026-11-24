ALTER TABLE accounts ADD COLUMN currency text NOT NULL DEFAULT 'MYR'
  CHECK (currency ~ '^[A-Z]{3}$');
