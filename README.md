# RentGo

RentGo is an Indonesian motorcycle rental marketplace. The interface is in `index.html`; its authenticated API and PostgreSQL database run together as a Node.js service. The browser keeps only an in-memory view while the app is open and does not persist application data in `localStorage`.

## Run locally

1. Install Node.js 20.12 or newer.
2. Install dependencies with `npm install`.
3. Copy `.env.example` to `.env` and set `DATABASE_URL` to a PostgreSQL connection string.
4. Run `npm run dev` for watch mode or `npm start`.

Open the site at `http://localhost:3000`. Opening `index.html` as a `file://` URL will not connect to the API.

## Deploy to Railway

1. Push the repository to GitHub and create a Railway project from that repository.
2. Add a Railway PostgreSQL service to the project.
3. In the RentGo service's Variables, set `DATABASE_URL` to a reference to the PostgreSQL service's `DATABASE_URL` variable (for example, `${{Postgres.DATABASE_URL}}`; use the actual service name).
4. Railway uses `railway.json` to install dependencies, start the Node service, and check `/api/health`. Generate a public domain in the service's Networking settings.
5. Apply `database/schema.sql` and then `database/features.sql` in the PostgreSQL service's query console when starting with an empty database.
6. Confirm the deployment at `/api/health`; a successful response is `{"status":"ok","database":"connected"}`.

The service needs no Vercel account or Vercel Functions. Railway sets `PORT` at runtime. Uploaded images are stored as small data URIs in PostgreSQL, as before.

### Move existing database data

If the current Neon/Vercel database contains accounts or rental data you need to keep, do not initialize an empty database and start using it before migrating. Back up the existing database and restore that backup to the Railway PostgreSQL database. `pg_dump` and `pg_restore` are PostgreSQL client tools; use the existing database's direct connection URL and Railway's public connection URL (enable the Railway TCP proxy temporarily if needed). Keep both URLs private, and disable the public proxy when the migration is finished.

In PowerShell, first set `SOURCE_DATABASE_URL` and `DATABASE_URL` in the current shell using a private method (do not put either credential in command history), then run:

```powershell
pg_dump --no-owner --no-acl --format=custom --file=rentgo.dump "$env:SOURCE_DATABASE_URL"
pg_restore --no-owner --no-acl --clean --if-exists --dbname="$env:DATABASE_URL" .\rentgo.dump
```

The restore replaces objects in the target database. Use a new/empty Railway database for the first migration, and verify `/api/health` and sign-in after the restore. Do not run the schema SQL files on top of a restored full database unless you are applying a later schema update.

### Provision the administrator account

After the schema is present, set `DATABASE_URL` to the Railway database connection string and run the seed script from the project folder. On Windows PowerShell, enter the password without displaying it:

```powershell
$secure = Read-Host "Admin password" -AsSecureString
$ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
  npm run seed:admin
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
  Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
```

The email defaults to `admin@rentgo.id`; set `ADMIN_EMAIL` to override it. The script hashes the password and creates or updates the admin account. Admins cannot register from the public form. Use a strong, unique password.

Do not commit `.env` or `.env.local`. Railway provides production environment variables at runtime; `.env.example` contains only a placeholder.

## API

- `GET /api/health` — checks the database connection.
- `POST /api/auth/register` — creates a buyer or seller account. JSON: `{ "name", "email", "password", "role" }`.
- `POST /api/auth/login` — signs in. JSON: `{ "email", "password" }`.
- `GET /api/auth/me` — returns the current session user or `null`.
- `POST /api/auth/logout` — revokes the current session.
- `GET /api/motors` — lists available database-backed listings.
- `POST /api/motors` — creates a listing for the signed-in seller. JSON fields include `brand`, `name`, `year`, `pricePerHour`, and `pricePerDay`; location, description, helmet details, and a small photo are optional.
- `POST /api/admin/import-legacy` — admin-only import for an exported `rentgo_v7` backup. It maps old account IDs to PostgreSQL accounts by email.

Passwords are bcrypt-hashed, session tokens are stored as SHA-256 hashes, and the session cookie is HTTP-only, secure, and same-site. The API enforces account ownership and role checks. Business data and theme preferences are not persisted in browser storage.

### Import data from the old browser version

The old `rentgo_v7` data can be exported once from the browser and imported by an administrator. First, make sure each old buyer or seller has registered an account in the new app with the same email address and role. They will use their new account password; old passwords are never sent to or imported by the migration API. Then, in the browser on the RentGo site, open Developer Tools → Console and run:

```js
const raw = localStorage.getItem('rentgo_v7');
if (!raw) throw new Error('No legacy RentGo data found in this browser');
const link = document.createElement('a');
link.href = URL.createObjectURL(new Blob([raw], { type: 'application/json' }));
link.download = 'RentGo-Legacy.json';
link.click();
setTimeout(() => URL.revokeObjectURL(link.href), 1000);
```

Sign in to the new app as admin, open **Lainnya → Pengaturan → Data → Impor Data Lama**, and select `RentGo-Legacy.json`. The importer maps old account IDs to database accounts by email and imports motors, rentals, payment proofs, profiles/QRIS, chats, reviews, notifications, commissions, withdrawals, audit logs, balances, and settings. It never imports legacy passwords. Accounts without a matching database email are skipped; register those accounts first and retry the same file. The same file is safe to import again. Files can be up to 25 MB; embedded photos are compressed in the browser and the API payload is limited to 3.8 MB. Any photo that still exceeds 1 MB is omitted and reported so it can be uploaded again after migration.

## Repository files

The frontend loads data from `GET /api/data` and sends changed records through authenticated `PUT /api/state`. Focused endpoints also exist for rentals, chats, reviews, and withdrawals. Authentication actions share `/api/auth/:action`, and admin actions share `/api/admin/:action`. Other account, notification, commission, profile, and settings changes use `/api/state`.

Deploy `index.html`, `api/`, `database/`, `scripts/`, `server.js`, `package.json`, `package-lock.json`, `railway.json`, `.gitignore`, `.env.example`, and this README. Never commit database credentials.
