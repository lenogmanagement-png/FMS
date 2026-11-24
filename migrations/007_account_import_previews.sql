CREATE TABLE account_import_previews (
  id uuid PRIMARY KEY,
  company_id integer NOT NULL REFERENCES companies(id),
  user_id integer NOT NULL REFERENCES users(id),
  filename text NOT NULL,
  rows jsonb NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  result jsonb
);
