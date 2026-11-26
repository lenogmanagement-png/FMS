-- Balance Sheet and Budget imports follow the Profit and Loss import model:
-- one confirmed upload is one version (numbered separately per report) that may
-- cover several companies; the version applied most recently wins per company/month.
CREATE TABLE balance_sheet_import_previews (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  entries jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  result jsonb
);
CREATE TABLE balance_sheet_import_versions (
  id serial PRIMARY KEY,
  created_by integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  edited_by integer REFERENCES users(id),
  name text CHECK (char_length(name) <= 80),
  filenames text[] NOT NULL,
  company_count integer NOT NULL,
  period_count integer NOT NULL
);
-- profit_loss: AutoCount's uncoded PROFIT/(LOSS) row (current-year result under Retained Earnings).
CREATE TABLE balance_sheet_import_periods (
  version_id integer NOT NULL REFERENCES balance_sheet_import_versions(id),
  company_id integer NOT NULL REFERENCES companies(id),
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  filename text NOT NULL,
  profit_loss numeric(18,2),
  PRIMARY KEY (version_id, company_id, year, month)
);
CREATE INDEX balance_sheet_import_periods_lookup ON balance_sheet_import_periods(company_id, year, month, version_id DESC);
-- Month-end balances, each account's own figure (AutoCount parent minus its children).
CREATE TABLE balance_sheet_import_values (
  version_id integer NOT NULL,
  company_id integer NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  account_code text NOT NULL REFERENCES shared_accounts(code),
  amount numeric(18,2) NOT NULL,
  PRIMARY KEY (version_id, company_id, year, month, account_code),
  FOREIGN KEY (version_id, company_id, year, month) REFERENCES balance_sheet_import_periods
);

CREATE TABLE budget_import_previews (
  id uuid PRIMARY KEY,
  user_id integer NOT NULL REFERENCES users(id),
  entries jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  result jsonb
);
CREATE TABLE budget_import_versions (
  id serial PRIMARY KEY,
  created_by integer NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  applied_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz,
  edited_by integer REFERENCES users(id),
  name text CHECK (char_length(name) <= 80),
  filenames text[] NOT NULL,
  company_count integer NOT NULL,
  period_count integer NOT NULL
);
CREATE TABLE budget_import_periods (
  version_id integer NOT NULL REFERENCES budget_import_versions(id),
  company_id integer NOT NULL REFERENCES companies(id),
  year integer NOT NULL CHECK (year BETWEEN 2000 AND 2100),
  month integer NOT NULL CHECK (month BETWEEN 1 AND 12),
  filename text NOT NULL,
  PRIMARY KEY (version_id, company_id, year, month)
);
CREATE INDEX budget_import_periods_lookup ON budget_import_periods(company_id, year, month, version_id DESC);
CREATE TABLE budget_import_values (
  version_id integer NOT NULL,
  company_id integer NOT NULL,
  year integer NOT NULL,
  month integer NOT NULL,
  account_code text NOT NULL REFERENCES shared_accounts(code),
  amount numeric(18,2) NOT NULL,
  PRIMARY KEY (version_id, company_id, year, month, account_code),
  FOREIGN KEY (version_id, company_id, year, month) REFERENCES budget_import_periods
);
