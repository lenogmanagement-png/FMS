# Administrator and deployment guide

## Development / demonstration

Set `DATABASE_URL` in Replit Secrets, run `npm install`, then `npm run dev`. The supplied `.replit` exposes internal port 5000. Migrations are applied transactionally and recorded in `schema_migrations`. Seeding runs only if no users exist and demo mode is enabled. All company particulars and counterparties are fictional and unverified.

Use the top company selector to switch entity or add an empty company. In System Administration, grant or revoke user access by clicking the company tags. The backend enforces the same permission on direct API requests. Read-only auditors cannot mutate records. Create new users with a password of at least twelve characters; production account lifecycle controls still require further work.

Company profiles can be edited from Master Data → Companies. Chart accounts can be added and edited, arranged in a same-classification hierarchy and deactivated. Posted accounting classification and codes are preserved. Period control locks or reopens a month with management authority and an audit event.

Demonstration companies are independent legal-entity datasets. System Administration provides archive/restore controls; archiving hides assigned demo companies, retains immutable ledger history and leaves non-demo companies untouched. For real use, create clean non-demo companies in a separate production database. Never rename a fictional seeded company and treat its ledger as live opening balances.

## Production setup

1. Provision a separate PostgreSQL database and private durable upload volume. Use least-privilege database roles; separate migration and runtime permissions before release.
2. Configure host environment variables (Replit Secrets), never source-controlled credentials:
   - `DATABASE_URL`: production PostgreSQL connection, with TLS as required by the host.
   - `NODE_ENV=production`.
   - `DEMO_MODE=false`.
   - `PORT=5000` or the host's assigned port.
   - `UPLOAD_DIR`: absolute path of the durable private uploads volume.
3. Apply `npm run db:migrate` to a staged database first. Back up before applying production migrations.
4. Set `ADMIN_EMAIL`, `ADMIN_NAME`, and `ADMIN_PASSWORD` (at least fourteen characters). Run `npm run admin:create`. Remove bootstrap variables afterward. The command refuses duplicate identities and never prints the password.
5. Run `npm run build`, then `npm start`. The Replit deployment configuration uses these commands. A reverse proxy must terminate HTTPS; production session cookies are HttpOnly, SameSite=Lax and Secure.
6. Sign in with your administrator, create a company, configure particulars and verified tax settings, then grant company access to finance users. The empty company receives a separate chart of accounts and bank mapping.
7. Validate the full readiness checklist, accountant policies, backup restore and deployment-specific authentication before introducing actual financial data.

Known demo passwords and demo sessions are rejected when demo mode is disabled. Production automatic demo login is disabled. An administrator cannot turn fictional demo identities into a secure production login simply by reusing the development database.

## Backups and restore

Use managed encrypted PostgreSQL backups with point-in-time recovery where available. For a logical backup, use `pg_dump --format=custom --file=<private-backup-file> <connection>` through a secure secrets-aware job. Back up the uploads volume separately, coordinated with its metadata; encrypt stored backups and restrict their access.

`npm run backup:verify` actually creates a logical dump, restores into a fresh temporary database, compares journal entry counts, line counts, attachment metadata counts and ledger balance, then drops that temporary database. It requires `pg_dump`, `pg_restore` and temporary database-creation authority. Do not grant the application runtime role this authority in production; use an administrative recovery job.

For recovery, restore a dump into a clean isolated database with `pg_restore --exit-on-error --no-owner --no-privileges`, restore the matching private upload files, run migrations only after comparing the schema version, and verify trial balance, AR/AP controls, permissions and document downloads. A successful database restore alone does not verify file contents or host-level disaster recovery. Set and test recovery time and recovery point objectives before release.

## Credentials and integrations

No MyInvois secrets are stored by this release. The UI correctly reports Not Connected. Configure and validate a future encrypted company-specific credential provider, document signing, current UBL/schema validation, taxpayer validation, authority status polling and sandbox certification before enabling live submission. No UI action claims statutory success.
