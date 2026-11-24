-- Promote active company definitions only; archived test/history rows are not
-- authoritative. Never replace IDs used by existing journal entries.
DO $$
BEGIN
  IF EXISTS (
    SELECT a.code FROM accounts a JOIN companies c ON c.id=a.company_id
    WHERE c.active GROUP BY a.code
    HAVING count(DISTINCT (a.name,a.type,a.parent_code,a.category_id,a.currency,a.active)) > 1
  ) THEN
    RAISE EXCEPTION 'Conflicting account definitions must be resolved before sharing the chart';
  END IF;
END $$;

CREATE TABLE shared_accounts (
  code text PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL CHECK(type IN ('asset','liability','equity','revenue','cost','expense')),
  parent_code text REFERENCES shared_accounts(code) DEFERRABLE INITIALLY DEFERRED,
  active boolean NOT NULL DEFAULT true,
  category_id integer REFERENCES account_categories(id),
  currency text NOT NULL DEFAULT 'MYR' CHECK(currency ~ '^[A-Z]{3}$')
);
INSERT INTO shared_accounts(code,name,type,parent_code,active,category_id,currency)
SELECT DISTINCT ON(a.code) a.code,a.name,a.type,a.parent_code,COALESCE(a.active,true),a.category_id,a.currency
FROM accounts a JOIN companies c ON c.id=a.company_id WHERE c.active ORDER BY a.code,a.company_id;

INSERT INTO accounts(company_id,code,name,type,active,category_id,currency)
SELECT c.id,a.code,a.name,a.type,a.active,a.category_id,a.currency
FROM companies c CROSS JOIN shared_accounts a
ON CONFLICT(company_id,code) DO NOTHING;
UPDATE accounts a SET name=s.name,type=s.type,parent_code=s.parent_code,active=s.active,category_id=s.category_id,currency=s.currency
FROM shared_accounts s WHERE a.code=s.code;

-- Previously reviewed actions described one company; require a fresh review.
DELETE FROM account_import_previews;
DELETE FROM account_reset_previews;
