-- AutoCount Profit and Loss statement imports. One confirmed upload is one
-- version and may cover several companies. The newest version covering a
-- company/month replaces earlier figures for that whole month.
CREATE TABLE profit_loss_import_previews (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  entries jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  result jsonb
);

CREATE TABLE profit_loss_import_versions (
  id serial PRIMARY KEY,
  created_by integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  filenames text[] NOT NULL,
  company_count integer NOT NULL,
  period_count integer NOT NULL
);

CREATE TABLE profit_loss_import_periods (
  version_id integer NOT NULL REFERENCES profit_loss_import_versions(id),
  company_id integer NOT NULL REFERENCES companies(id),
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  filename text NOT NULL,
  PRIMARY KEY (version_id, company_id, year, month)
);
CREATE INDEX profit_loss_import_periods_lookup ON profit_loss_import_periods(company_id, year, month, version_id DESC);

-- Amounts are each account's own figure (AutoCount parent rows minus their
-- children), already in report sign, so report rollups do not double-count.
CREATE TABLE profit_loss_import_values (
  version_id integer NOT NULL,
  company_id integer NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  account_code text NOT NULL REFERENCES shared_accounts(code),
  amount numeric(18,2) NOT NULL,
  PRIMARY KEY (version_id, company_id, year, month, account_code),
  FOREIGN KEY (version_id, company_id, year, month) REFERENCES profit_loss_import_periods
);
