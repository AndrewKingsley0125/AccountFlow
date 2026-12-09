# AccountFlow

Bank account order management: a **customer portal** for submitting and tracking applications and an **admin portal** built around a drag-and-drop Kanban board.

| Layer | Stack |
|---|---|
| Frontend | React 18 + TypeScript, Vite, Tailwind CSS, TanStack Query, dnd-kit, lucide icons |
| Backend | Node.js + Express 5 + TypeScript, Zod validation |
| Database | MySQL 8 via Prisma ORM |
| Auth | JWT (Bearer) + bcrypt, role-based access (Admin / Reviewer / Customer) |
| Files | Driver's license images stored as `MEDIUMBLOB` in MySQL – no cloud storage |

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

| Role | Email | Password |
|---|---|---|
| Administrator | `admin@accountflow.dev` | `Admin@12345` |
| Reviewer | `reviewer@accountflow.dev` | `Reviewer@123` |
| Customer (completed account) | `john.doe@example.com` | `Customer@123` |

All seeded customers use the password `Customer@123` (e.g. `daniel.carter@example.com`). The seed names, emails (`@example.com`), banks and license images are fictional.

### Production

```bash
npm run build
NODE_ENV=production npm start   # serves the API and the built client on PORT
```

---

## Features

### Customer portal
- Registration with email verification (6-digit code)
- **Submit Order** 4-step wizard: Personal Info → Email & Security → Documents → Review. The draft is saved automatically (files and tokens are not saved)
- Ownership of the bank registration email is proven with a one-time code. **Mailbox passwords are never requested or stored**
- Driver's license upload (front + back) by drag and drop, with preview and checks on file type and size
- **My Orders**: vertical status timeline; orders on hold show the reason and an "Upload new documents" action
- **Dashboard**: account-ready banner, bank account (masked, reveal on demand), profile, payment schedule, wallet address with copy, upcoming payment countdown, recent activity
- **Payment History** with filters and pagination; **My Account** (profile and password)

### Admin portal
- **Dashboard**: KPI tiles, 14-day order chart, pipeline by status, "Needs attention", recent activity
- **Orders Kanban** with five columns: New Orders, Under Review, In Progress, Completed, Rejected / On Hold
  - Drag and drop with valid/invalid drop targets highlighted; the board updates immediately and rolls back on error
  - Dropping on **Completed** opens a checklist (licenses verified, bank email verified) and requires the **manually entered verified bank account**, a profile, and optionally a payment schedule
  - Dropping on **Rejected / On Hold** requires a reason (quick-pick chips); the customer is emailed
  - Cards show ID, name, email, phone, document status, profile, masked account, hold reason, date, reviewer avatar, note count, and an aging badge once a status is 3+ days old
  - Column menu: sort newest/oldest, collapse
  - Search, profile, date range and more filters (reviewer, document status), all kept in the URL
  - **Table View** with sorting, pagination, and bulk move/assign
- **Order drawer** with Overview / Account & Setup / Activity tabs, keyboard shortcuts (Esc, ← →) and copy buttons
  - Overview: customer info, license viewer (zoom/rotate, Verify / Reject with reason), processing stepper, reviewer and profile assignment, notes
  - Account & Setup: bank account (encrypted, audited reveal), profile assignment, payment schedule, wallets (add, verify, link), recent transactions
  - Activity: complete audit timeline
- Pages for **Customers**, **Profiles** (CRUD), **Bank Accounts**, **Payment Schedules** ("Queue next" payment), **Wallets** (verify ownership), **Payments** (create → authorize → complete/fail/cancel), **Audit Logs**, **Settings** (team and roles)

### Roles

| Capability | Admin | Reviewer | Customer |
|---|:-:|:-:|:-:|
| View board, review documents, add notes, assign reviewer, move orders (not to Completed) | ✅ | ✅ | – |
| Complete orders, enter bank details, reveal account numbers | ✅ | – | own only (reveal) |
| Profiles, schedules, wallets, transactions, staff, audit log | ✅ | read-only (no audit log) | – |
| Submit and track own orders | – | – | ✅ |

---

## Security design

- **Passwords**: bcrypt (cost 12); login timing is the same whether or not the user exists; rate-limited auth endpoints
- **Sessions**: short-lived JWTs. The user is reloaded on every request, so deactivation and role changes apply immediately
- **No mailbox credentials**: email ownership is proven with a one-time code (HMAC-hashed, 10-minute expiry, 5 attempts, resend cooldown) plus a signed 2-hour token tied to the user and email
- **Bank account numbers**: AES-256-GCM encrypted; only the last 4 digits are kept in plain text; every reveal is audit-logged and served with `no-store`
- **Wallets**: public addresses only, validated per network; input that looks like a private key or seed phrase is rejected; transfers only go to **verified** wallets owned by the account holder
- **Documents**: stored in MySQL BLOBs; file type detected from the file's contents (magic bytes); size-limited; served only to the owner or staff with `nosniff`, `no-store` and a locked-down CSP. Other users get a 404, so document IDs can't be probed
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
| Customer | `POST /api/customer/bank-email/request`, `/confirm` · `GET/POST /orders` (multipart) · `GET /orders/:id` · `PUT /orders/:id/documents` · `GET /overview` · `GET /transactions` · `POST /bank-accounts/:id/reveal` |
| Documents | `GET /api/documents/:id` (owner or staff) |
| Admin orders | `GET/POST /api/admin/orders` · `GET/PATCH /orders/:id` · `PATCH /orders/:id/status` · `POST /orders/:id/notes` · `PUT /orders/:id/documents` · `PUT /orders/:id/bank-account` · `PATCH /admin/documents/:id` |
| Admin management | `GET /stats` · `GET /customers` · `GET/POST /staff` · `PATCH /users/:id/status` · `GET/POST/PATCH/DELETE /profiles` · `GET /bank-accounts` · `POST /bank-accounts/:id/reveal` · `PUT /bank-accounts/:id/profile` · `PUT /bank-accounts/:id/schedule` · `GET /payment-schedules` · `POST /payment-schedules/:id/generate` · `GET/POST/PATCH/DELETE /wallets` · `PATCH /wallets/:id/verify` · `GET/POST /transactions` · `POST /transactions/:id/{authorize,complete,fail,cancel}` · `GET /audit-logs` |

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
