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

## Tests

Needs Python Playwright and a running app on an empty database:

    BASE=http://localhost:3000 AUTOMATION_KEY=... npm run test:e2e

## Not in this version

Online payments, parent portal, exam marks, Sinhala, direct .xlsx import (save as CSV UTF-8), subscription billing for your own customers, password reset, offline use.
The login attempt limit is kept in memory, so it resets on restart and is per server instance.
