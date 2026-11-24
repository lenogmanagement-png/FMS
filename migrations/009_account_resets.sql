CREATE TABLE account_reset_previews (
  id uuid PRIMARY KEY,
  company_id int NOT NULL REFERENCES companies,
  user_id int NOT NULL REFERENCES users,
  snapshot text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes',
  result jsonb
);
