# AccountFlow

Bank account order management for **Admins** and **Creators**, with a drag-and-drop Kanban board. The customer portal is temporarily disabled.

| Layer | Stack |
|---|---|
| Frontend | React 18 + TypeScript, Vite, Tailwind CSS, TanStack Query, dnd-kit, lucide icons |
| Backend | Node.js + Express 5 + TypeScript, Zod validation |
| Database | MySQL 8 via Prisma ORM |
| Auth | JWT (Bearer) + bcrypt, role-based access (Admin / Creator) |
| Files | Driver's license and SSN document images stored as `MEDIUMBLOB` in MySQL – no cloud storage |

---

## 1. Prerequisites

- **Node.js 20+** (tested on 24) and npm 10+
- **MySQL 8.x** – either a local install or Docker (`docker-compose.yml` is included)

## 2. Install

```bash
npm install
```

This installs both workspaces (`server/`, `client/`) and generates the Prisma client.
npm 11+ asks before running install scripts; the ones Prisma and esbuild need are already approved in the root `package.json` (`allowScripts`).

## 3. Start MySQL

**Option A – Docker** (also starts [Mailpit](http://localhost:8025), a local inbox for emails):

```bash
docker compose up -d
```

**Option B – local MySQL**: create a database and user:

```sql
CREATE DATABASE accountflow CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'accountflow'@'localhost' IDENTIFIED BY 'accountflow';
GRANT ALL PRIVILEGES ON accountflow.* TO 'accountflow'@'localhost';
```

## 4. Configure the environment

```bash
cp server/.env.example server/.env
```

Then set real secrets in `server/.env`:

| Variable | Description |
|---|---|
| `DATABASE_URL` | `mysql://USER:PASSWORD@HOST:3306/accountflow` |
| `JWT_SECRET` | ≥ 32 random chars – `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"` |
| `JWT_EXPIRES_IN` | Session lifetime, default `8h` |
| `ENCRYPTION_KEY` | 64 hex chars (AES-256 key for bank account numbers) – `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `CLIENT_ORIGIN` | Allowed browser origin(s), comma separated. Default `http://localhost:5173` |
| `MAX_UPLOAD_MB` | Max size per license image (default 5) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_SECURE` | Outgoing mail. **Leave `SMTP_HOST` empty to print emails to the server console.** With Docker Mailpit use `SMTP_HOST=localhost`, `SMTP_PORT=1025`. |
| `MAIL_FROM` | Sender address |
| `EMAIL_DEV_MODE` | `true` returns verification codes in API responses and shows them in the UI – **development only, set `false` in production** |

> ⚠️ Keep `ENCRYPTION_KEY` safe and stable. Changing it makes stored account numbers unreadable.

## 5. Create the schema and sample data

```bash
npm run db:deploy   # applies prisma/migrations (creates all tables)
npm run db:seed     # loads realistic sample data (wipes existing data!)
```

During schema development use `npm run db:migrate` (needs permission to create a shadow database) and `npm run db:reset` to rebuild from scratch.

## 6. Run

```bash
npm run dev
```

- Web app: <http://localhost:5173> (Vite proxies `/api` to the server)
- API: <http://localhost:4000/api/health>

### Demo accounts (from the seed)

Set VITE_DEMO_ACCOUNTS=true in client/.env.local to show demo login buttons after loading the sample data. Admins can add Creator accounts for an existing database under Settings → Team & roles.

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@accountflow.dev` | `Admin@12345` |
| Creator | `reviewer@accountflow.dev` | `Reviewer@123` |


### Production

```bash
npm run build
NODE_ENV=production npm start   # serves the API and the built client on PORT
```

---

### Free deployment

Render runs the API and frontend as one Free web service. TiDB Cloud Starter provides the MySQL-compatible database within its free quota. [Render Free](https://render.com/docs/free) · [TiDB Cloud Starter](https://docs.pingcap.com/tidbcloud/select-cluster-tier/?compatibility=mysql&plan=starter)

1. Create a **MySQL-compatible Starter** instance in TiDB Cloud using the free plan. Create an empty database named `accountflow`. From **Connect**, select **Prisma** and copy the connection URL with `sslaccept=strict`. Set its database name to `accountflow`. [TiDB and Prisma connection guide](https://docs.pingcap.com/developer/dev-guide-sample-application-nodejs-prisma/)
2. Publish the project source to your Git repository. In Render, choose **New → Blueprint**, connect the repository, and select the branch with `render.yaml`. The blueprint selects Free and applies Prisma migrations during the build. [Render Blueprint setup](https://render.com/docs/infrastructure-as-code)
3. Enter the required values in Render:
   - `DATABASE_URL` uses the TiDB Prisma connection URL.
   - `ENCRYPTION_KEY` is a new 64-character hex key. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and keep the key stable across deploys.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` create the first Admin. Use a unique password for the hosted account. Render generates `JWT_SECRET`.
4. After the deploy reports healthy, open the Render URL and sign in. Use **Settings → Team & roles** to add a Creator and **Customers** to add owners.

This setup starts with an empty database. The local database and demo accounts are separate. Render pauses the free web service after inactivity, so the first request after a pause can be slow. [Render free instance limits](https://render.com/docs/free)

## Features

### Order workflow

1. An Admin creates a New order with an account name, an existing customer as owner, address, phone, email, password, SSN, and images of both sides of the driver’s license. 2FA is optional.
2. An Admin moves the card to In Progress using the information saved on the order.
3. A Creator opens the In Progress card, uses the supplied information to open the bank account outside AccountFlow, and enters the bank details to complete the order.

Creators can review the documents and add notes while an order is In Progress. Admins retain access to the full board, account management, payment schedules, wallets, payments, and audit logs.

The workflow migration moves existing Reviewer memberships to Creator and preserves customer records. Customer login, registration, and portal routes are disabled. Their implementation is kept for later reactivation.

---

Both address fields search saved addresses and send the search text to the ArcGIS suggestion endpoint without an API key. Set the server-side GEOAPIFY_API_KEY to use Geoapify for suggestions. [ArcGIS suggest documentation](https://developers.arcgis.com/rest/geocode/suggest/)

## Security design

- **Passwords**: bcrypt (cost 12); login timing is the same whether or not the user exists; rate-limited auth endpoints
- **Sessions**: short-lived JWTs. The user is reloaded on every request, so deactivation and role changes apply immediately
- **Order passwords**: encrypted with AES-256-GCM. Admins can reveal them, and Creators can reveal passwords set by an Admin while the order is In Progress. Reveals are audited and served with `no-store`.
- **Bank account numbers**: AES-256-GCM encrypted; only the last 4 digits are kept in plain text; every reveal is audit-logged and served with `no-store`
- **Wallets**: public addresses only, validated per network; input that looks like a private key or seed phrase is rejected; transfers only go to **verified** wallets owned by the account holder
- **Documents**: stored in MySQL BLOBs; file type detected from the file's contents (magic bytes); size-limited; served to Admins and to Creators while the order is In Progress with `nosniff`, `no-store` and a locked-down CSP. Other users get a 404, so document IDs can't be probed
- **Validation**: Zod on every request body and query, ABA routing-number checksum, phone normalisation, enforced status transitions (Completed is final)
- **Audit log**: logins (including failures), status changes, document reviews, bank account changes and reveals, profile/schedule/wallet/transaction actions and staff changes, each with actor, time and IP
- **HTTP**: Helmet security headers, CORS allow-list, JSON body limit, uniform error responses (no stack traces)

> Tokens are kept in `localStorage` for simplicity. For stricter deployments, move them to `HttpOnly` cookies with CSRF protection.

---

## Project structure

```
├── docker-compose.yml        MySQL 8 + Mailpit
├── server/
│   ├── prisma/
│   │   ├── schema.prisma     16 tables (users, roles, orders, documents, bank_accounts, …)
│   │   ├── migrations/       SQL migration
│   │   ├── seed.ts           sample data
│   │   └── sample-images.ts  generates placeholder license PNGs
│   └── src/
│       ├── config.ts         validated environment
│       ├── app.ts / index.ts
│       ├── lib/              prisma, crypto, mailer, audit, files, domain rules
│       ├── middleware/       auth (JWT + RBAC), upload (multer), error handler
│       ├── services/         orders workflow, email verification, serializers
│       └── routes/           auth, customer, documents, admin/{orders,management}
└── client/
    └── src/
        ├── lib/              api client, auth context, queries, formatting, status config
        ├── components/       ui kit, app shell, Kanban, drawer, modals, uploads
        └── pages/            auth/, admin/, customer/
```

### Database tables

`roles`, `users`, `user_roles`, `email_verifications`, `orders`, `order_status_history`, `order_notes`, `documents`, `bank_accounts`, `profiles`, `account_assignments`, `payment_schedules`, `wallets`, `transactions`, `audit_logs`

## REST API (summary)

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `POST /login`, `GET/PATCH /me`, `POST /change-password`, `POST /verify-email/request`, `POST /verify-email/confirm` |
| Customer (disabled) | `POST /api/customer/bank-email/request`, `/confirm` · `GET/POST /orders` (multipart) · `GET /orders/:id` · `PUT /orders/:id/documents` · `GET /overview` · `GET /transactions` · `POST /bank-accounts/:id/reveal` |
| Documents | `GET /api/documents/:id` (Admin or Creator for In Progress orders) |
| Admin orders | `GET/POST /api/admin/orders` · `GET/PATCH /orders/:id` · `PATCH /orders/:id/status` · `POST /orders/:id/notes` · `PUT /orders/:id/documents` · `PUT /orders/:id/bank-account` · `PATCH /admin/documents/:id` |
| Admin management | `GET /stats` · `GET /customers` · `GET/POST /staff` · `PATCH /users/:id/status` · `GET/POST/PATCH/DELETE /profiles` · `GET /bank-accounts` · `POST /bank-accounts/:id/reveal` · `PUT /bank-accounts/:id/profile` · `PUT /bank-accounts/:id/schedule` · `GET/POST/PATCH/DELETE /wallets` · `PATCH /wallets/:id/verify` · `POST /transactions` · `POST /transactions/:id/{confirm,fail}` · `GET /audit-logs` |
| Staff payments and reviews (Admin and Creator) | `GET /api/admin/payment-schedules` · `GET /api/admin/transactions` · `POST /api/admin/payment-schedules/:id/withdraw` (Creator) · `GET /api/admin/reviews/counts` · `POST /api/admin/reviews/viewed` · `POST /api/admin/reviews/:id` |

## Scripts

| Command | Description |
|---|---|
| `npm run dev` | API + web app with hot reload |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | Type-check both workspaces |
| `npm run db:deploy` | Apply migrations |
| `npm run db:migrate` | Create a new migration from schema changes |
| `npm run db:seed` | Reset and load sample data |
| `npm run db:reset` | Drop, re-migrate and seed |
| `npm run db:studio` | Prisma Studio (DB browser) |
