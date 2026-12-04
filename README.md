# Tuition Class Manager (MVP)

Students, classes, attendance, monthly fees, receipts, parent reminders and reports for Sri Lankan tuition classes. English and Tamil.

## Run locally

    npm install
    cp .env.example .env.local      # fill in the values
    set -a; . ./.env.local; set +a  # the migration reads these from the shell
    npm run build
    npm start                       # creates the tables, then serves on :3000

Open http://localhost:3000/signup to create the first institute. With `npm start` over plain http, set `COOKIE_SECURE=false`.

## Deploy on Railway

1. Push this folder to a Git repository and create a Railway project from it.
2. Add a PostgreSQL service.
3. Set `DATABASE_URL` (reference the Postgres service), `SESSION_SECRET` and `AUTOMATION_KEY`.
4. Deploy. `npm start` applies `db/schema.sql` on each start.

Supabase also works as the database: use its direct or session-pooler connection string.

## Weekly and monthly use

1. Add classes, then students (or import a CSV), and enrol them.
2. Mark attendance. Absences marked for today queue a parent alert.
3. Each month, open Fees and press "Create monthly fees". Running it again adds only missing ones.
4. Record payments and print receipts.

Messages are queued only for students whose parent consent is ticked.

## Reminders with n8n

The workflow **Tuition Manager - parent reminders (WhatsApp / SMS / Email)** is in your n8n (unpublished).
Every 10 minutes, 7am-8pm Colombo time, it asks the app to queue due fee reminders, claims up to 20 waiting
messages, sends each by WhatsApp (Evolution API or WhatsApp Cloud API), SMS (Notify.lk) or email (SMTP),
and reports each result back. The Reminders page shows whether n8n has checked in during the last 30 minutes.

Setup (also on the sticky note in the workflow):

1. **Config** node: `appUrl` (your deployed app), `evolutionInstance` (the WhatsApp number to send from),
   `notifyUserId` and `smsSenderId` (Notify.lk), `emailFrom`.
2. Create a **Header Auth** credential: Name `Authorization`, Value `Bearer <AUTOMATION_KEY>`.
   Pick it on *Queue due fee reminders*, *Claim waiting messages*, *Tell the app: sent* and *Tell the app: failed*.
3. Set `whatsappProvider` to `evolution` (default) or `cloud`. The Cloud API needs the approved templates below
   and `cloudPhoneNumberId`.
4. Add a test student with your own number and parent consent, run the workflow once, check the Reminders page, then publish.

### WhatsApp templates to get approved (languages `en` and `ta`)

| Name | Body (English) |
| --- | --- |
| tcm_before | Reminder: {{1}}'s {{2}} class fee of {{3}} is due on {{4}}. Thank you, {{5}}. |
| tcm_overdue | {{1}}'s {{2}} class fee of {{3}} was due on {{4}}. Please pay soon. Thank you, {{5}}. |
| tcm_overdue7 | Second reminder: {{1}}'s {{2}} class fee of {{3}} is still unpaid, due {{4}}. Thank you, {{5}}. |
| tcm_absent | {{1}} was absent from the {{2}} class on {{3}}. Please contact {{4}}. |

Template names are `tcm_<kind>`; each needs an `en` and a `ta` version (8 in total). For the `ta` versions, adapt the Tamil wording in `lib/reminders.ts`, keeping the same variable numbers.

### Automation API (header `Authorization: Bearer <AUTOMATION_KEY>`)

- `POST /api/automation/queue` queues due fee reminders. Safe to repeat.
- `POST /api/automation/pending` claims up to 20 messages.
- `POST /api/automation/result` with `{ "id": 1, "ok": true }`.

A message stuck in `sending` can be retried from the Reminders page after 10 minutes. Check with the provider first, as it may already have gone out.

## Plans and billing

New sign-ups get a **14-day free trial** (30 students, owner login only, 50 SMS units a month).
Limits are in `lib/plan-data.json`:

| Plan | Price / month | Active students | Logins | SMS units / month |
| --- | --- | --- | --- | --- |
| Trial (14 days) | Free | 30 | 1 | 50 |
| Teacher | LKR 2,500 | 100 | 1 | 300 |
| Institute | LKR 4,500 | 300 | 3 | 1,000 |
| Centre | LKR 7,500 | 800 | Unlimited | 2,500 |

Owners see usage and choose a plan on **Plan & billing**. Choosing records a request; nobody is charged in the app.
When the trial or paid period ends, the app locks (data is kept, Plan & billing and My profile stay open),
changes are refused, and n8n stops sending that institute's messages. SMS over the monthly allowance is logged
as failed with "Monthly SMS allowance used up". Tamil and Sinhala SMS use more units (70 characters each).

Manage clients from a shell with `DATABASE_URL` set:

    node scripts/plan.mjs list                                  # all institutes, plan, end date, requests
    node scripts/plan.mjs set owner@example.com teacher 1       # activate or extend by months (12 for yearly)
    node scripts/plan.mjs trial owner@example.com 2026-12-31    # extend a trial

Optional: set `BILLING_NOTE` to your own payment instructions (bank details, WhatsApp number).

## Platform admin (for you)

A separate admin area at `/admin` with its own login. Client logins cannot open it and admin logins cannot open a client's app.

Create your admin account with environment variables (easiest on Railway or any host):

1. Add `ADMIN_EMAIL`, `ADMIN_PASSWORD` (at least 10 characters) and optionally `ADMIN_NAME`.
2. Deploy or restart. The start-up log shows `Admin account created: <email>`.
3. Sign in at `/admin/login`, then delete `ADMIN_PASSWORD` from the variables.

Forgot the password? Set `ADMIN_PASSWORD` again and restart: the account gets the new password.
From a terminal you can also run:

    ADMIN_PASSWORD='choose-a-strong-one' node scripts/admin.mjs create you@example.com "Your Name"

Then sign in at `/admin/login`. It has:

- **Dashboard**: clients, paid and trial counts, monthly revenue (MRR), payments in the last 30 days, plan requests,
  trials ending soon, message results and the n8n connection, and recent admin activity.
- **Clients**: search and filters (trial, paid, requested, ended, paused). Each client page shows usage and lets you
  activate or extend a plan with the payment received (amount, method, slip reference), change the trial end date,
  pause or resume the account, reset a user's password (a temporary password is shown once), and keep a private note.
  Every change is recorded in the activity log.
- **Automation**: n8n connection, sent/failed/waiting by channel, failed messages across all clients, retry failed,
  release stuck messages, queue due reminders now, and the endpoints n8n calls. Set `APP_URL` to show your address.
- **Settings**: sign-up open, invite-code only or closed; trial length; payment instructions and support contact shown
  to owners; an announcement shown at the top of every client's app; the n8n workflow link; and admin accounts.

A paused client sees a "contact support" screen, nothing is sent for them, and their data is kept.

## Tests

Needs Python Playwright and a running app on an empty database:

    BASE=http://localhost:3000 AUTOMATION_KEY=... npm run test:e2e

## Not in this version

Online payments and automatic renewal, editing plan prices from the admin area, parent portal, exam marks, Sinhala, direct .xlsx import (save as CSV UTF-8), subscription billing for your own customers, password reset, offline use.
The login attempt limit is kept in memory, so it resets on restart and is per server instance.
