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
| tcm_absent | {{1}} was absent from the {{2}} class ({{3}}) on {{4}}. Thank you, {{5}}. |
| tcm_timetable | Class times for {{1}}: {{2}}, {{3}}. Thank you, {{4}}. |
| tcm_timechange | Class time change: {{1}}'s {{2}} class is now {{3}}. Thank you, {{4}}. |

Template names are `tcm_<kind>`; each needs an `en` and a `ta` version (12 in total). For the `ta` versions, adapt the Tamil wording in `lib/reminders.ts`, keeping the same variable numbers.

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

## Staff roles (Team & roles)
The owner gives each staff member a **role**, and the menu, buttons and pages follow it. Every page and server action also checks the permission, so a hidden button can't be used by typing the address. A role change applies on the user's next click.

**Ready-made roles** (the owner can change or delete them, or add new ones):

| Role | Can do |
|---|---|
| Teacher | see students and classes, mark attendance |
| Cashier | see students, see fees and receipts, record payments, see parent messages |
| Office admin | everything with students, classes, attendance and fees except voiding receipts; parent messages |
| Manager | everything above plus reports, voiding receipts and managing staff and roles |

**Permissions:**
- **Students:** see students; add, edit and import students.
- **Classes:** see classes and class times; edit classes, times and enrolments, and send timetables.
- **Attendance:** mark attendance.
- **Fees:** see fees and receipts; record payments; create monthly fees; void receipts.
- **Messages and reports:** see and retry parent messages; see reports and money totals.
- **Team:** manage staff and roles.

A permission brings what it needs with it (for example, recording payments includes seeing fees). Without fee access, money amounts are hidden from the dashboard, student and class pages.

**Owner only:** **Settings** and **Plan & billing** stay with the owner. Staff with "Manage staff and roles" (a manager) can add staff, change roles and edit roles, but they can't:
- give or edit that permission;
- change a manager's role;
- change their own role;
- disable themselves.

**Older staff:** staff added before roles existed keep their old access (everything except voiding receipts) until the owner picks a role for them. A role that is in use can't be deleted.

## Two-step sign-in
Every user (owner or staff) can turn on two-step sign-in in **My profile > Two-step sign-in**:
- **Authenticator app** (Google Authenticator, Microsoft Authenticator…): scan the QR code (or type the key), enter the first code. Standard TOTP (30-second codes); each code works once.
- **SMS code**: confirm a Sri Lankan mobile with a code; then each sign-in sends a 6-digit code (valid 5 minutes) through the n8n code workflow (`Tuition Manager - activation codes`, same webhook as activation codes).

Turning it on shows **8 one-time recovery codes** once (for a lost phone). In **My profile** the user can make new recovery codes or turn two-step off; both need the password.

How sign-in works and what protects it:
- **After the password**, the code is asked on `/login/verify`. That step is a server-side challenge that lasts 10 minutes and allows 5 wrong tries, after which the password is needed again. A new SMS code needs a 30-second wait, with at most 5 per sign-in.
- **Other browsers are signed out** when two-step is turned on or off, or the password changes (a session version in the sign-in cookie; older cookies keep working).
- **Storage:** authenticator secrets are encrypted (AES-256-GCM, key from `SESSION_SECRET`). Codes and recovery codes are stored only as HMAC hashes. These tables are not readable by the app's database role.
- **Admin:** client page > users shows **2-step**, and **Turn off 2-step** removes it for someone who lost their phone and codes (logged; it signs them out everywhere).
- **Keep `SESSION_SECRET` the same:** changing it makes saved authenticator set-ups unreadable, so those users would need an admin reset.

## Sign-up and activation
Sign-up checks the details before creating anything:
- **Institute name:** 3 to 80 characters, letters in any script plus digits and `. , & ' ( ) - /`; no website addresses. The same name in the same district can't be registered twice.
- **Email:** a valid address, with common typos caught (e.g. `gmial.com` asks "did you mean gmail.com?"); each email registers once.
- **Mobile number:** a Sri Lankan mobile (07X XXX XXXX), needed for the SMS code. It is also saved as the institute's contact number.

What was typed is kept for 5 minutes after an error (never the password).

After sign-up the app sends a **6-digit activation code** to the n8n workflow **Tuition Manager - activation codes** (webhook `/webhook/tcm-activation`, same `Authorization: Bearer <AUTOMATION_KEY>` key as the other workflows). It sends the code by the channels chosen in admin **Settings** (default email and SMS):
- **Email:** formatted, from the SMTP account.
- **SMS:** through Notify.lk; set `notifyUserId` and `smsSenderId` in the workflow's Config node.
- **WhatsApp:** through Evolution.

Put the workflow's Production URL in admin **Settings > Activation code webhook (n8n)**; if that is empty, the general notification webhook is used. `N8N_ACTIVATION_URL` (optional) sets it from the environment. Until the code is entered, every page and action redirects to `/activate`.
- **Expiry and tries:** a code expires after 15 minutes. After 5 wrong tries a new code is needed.
- **New codes:** at most one every 60 seconds and 5 an hour (the button counts down).
- **Wrong details:** a mistyped email or mobile can be corrected on the activation page.
- **Storage:** only an HMAC of the code is stored.
- **Admin:** **Clients > Not activated** lists waiting accounts; **Activate now** activates by hand (logged).
- **Existing institutes** are treated as already activated.

## Receipts and branding
In **Settings > Institute** the owner can upload a logo (PNG, JPG or WebP, up to 300 KB; checked by its content, stored in the database), and set a tagline, contact number and address. Receipts show them at the top and carry a round seal in the centre: **PAID** when that month's fee is fully paid by this payment, **PART PAID** with the balance due when some is still owed, **VOID** for a voided payment. The seal prints too.

## Ways to send (WhatsApp, SMS, Email)
Each student's parent can get messages by any mix of WhatsApp, SMS and email (at least one; the form will not let you untick the last). Every message goes out once on each chosen way, so SMS units are only used when SMS is ticked. In CSV import, the `channel` column accepts several, e.g. `whatsapp;email`.

## Class times
Each class can have several weekly times. In **Add class / Edit class**, pick one or more days (or the Mon–Fri / Sat & Sun shortcuts), then a start and end time; add another row for a different time, e.g. Sat & Sun 8.00–10.30 AM plus Wed 4.00–6.00 PM. Overlapping times on the same day are refused. Times are stored in `class_session` (Mon=1 … Sun=7); `class.schedule` keeps a text summary. On **Attendance**, classes that meet on the chosen day are listed first with their time.

Parents get the class times by their chosen channel (WhatsApp, SMS or email, in Tamil or English):
- **Send class times to parents** on a class page sends the timetable to every enrolled student's parent (with consent).
- **Edit class** with *Tell parents if the times change* ticked (default) sends the new times when the times actually change.
- **Enrol** with *Send the class times to the parent* ticked sends them to the new student's parent.
- Absence alerts include that day's class time, e.g. "... was absent from the A/L Physics class (4.00 PM – 6.00 PM) on 2026-12-04".

An unsent timetable for the same student and class is replaced by the newer one. In SMS, dashes and dots are sent as plain `-` and `;` so English messages stay at 160 characters a unit.

## Plan upgrade payments (request code, slip upload, n8n)

How it works:
1. The client picks a plan and period on **Billing** and presses Request. The app creates a request code such as `TCM-7K3Q9P` and a payment page `/pay/TCM-7K3Q9P`.
2. In the admin app, **Payments > New** lists the request. Open it and press **Send details**: the plan summary, amount, bank details, online payment link and the slip upload link go to the client by email and/or WhatsApp (through the n8n notifier), or you can use the WhatsApp/email buttons yourself.
3. The client pays (bank deposit or online transfer) and uploads the slip or receipt with the upload link. The code is already in the link.
4. n8n saves the file to Google Drive, reads payer name, amount, date and reference with OpenAI, and stores it in the `payment_slip` table against the request. The request moves to **Payments > To verify** and you get an email.
5. Check the slip against your bank statement and press **Approve** (activates the plan and tells the client) or **Reject** with a reason. Slips with no valid code appear under **Unmatched**, where you can link them to a request.
6. **Delete request** (bottom of a request) removes duplicates, tests or spam. Type the request code to confirm. Its slips move to Unmatched unless you tick "also delete". Approved requests can't be deleted because they are the record of a paid plan. Every delete is written to the admin log.

### n8n workflows (created unpublished)
| Workflow | What it does | Put its URL in admin Settings |
|---|---|---|
| Tuition Manager - payment slip upload form | Public form, saves the slip to Drive as `<CODE> - <payer> - <date>` | Slip upload form = `https://<n8n>/form/tcm-payment-slip` |
| Tuition Manager - payment slip processor | Watches the Drive folder, AI reads the slip, saves to Postgres, emails you | - |
| Tuition Manager - client payment notifier | Webhook the admin app calls to email/WhatsApp the client | n8n notify webhook = `https://<n8n>/webhook/tcm-notify` |

### One-time setup
1. **Railway app variables:** add `N8N_DB_PASSWORD` (at least 16 characters) and redeploy. On start the app enables the database login `n8n_slips`, which can only record slips and mark requests as "slip received"; it cannot read clients, students or anything else.
2. **Railway Postgres:** turn on the public network (TCP proxy) and note host and port from `DATABASE_PUBLIC_URL`.
3. **n8n Postgres credential** "Tuition Manager DB (n8n_slips)": that host, port and database, user `n8n_slips`, password = `N8N_DB_PASSWORD`, SSL on. Select it in **Save slip to Tuition Manager DB**.
4. **Google Drive:** create a folder (e.g. "TCM Payment Slips"); put its ID in the upload form's Drive node and in the processor's trigger.
5. **Processor Config node:** your email, sender address, admin app link.
6. **Notifier:** Header Auth credential "Tuition Manager automation key" with name `Authorization`, value `Bearer <AUTOMATION_KEY>`; set the billing WhatsApp instance and sender email in its Config node.
7. Publish the three workflows, then fill **Admin > Settings**: bank details, online payment link, slip upload form URL, n8n notify webhook.

The exact query n8n runs is in `n8n/slip-query.sql`.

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

## Expenses and profit

Included in the **Centre** plan and the **14-day free trial** only (`finance` in `lib/plan-data.json`). On the Teacher and Institute plans the menus are hidden, the pages send the owner to Plan & billing, and the plan cards show the feature as Centre-only. Expenses already recorded are kept if a plan changes and show again on Centre.

- **Expenses** (Money → Expenses): record hall rent, bills, salaries, printing and so on, with category, paid to, method (cash, bank, online, cheque), bill number, a note and an optional bill photo or PDF (up to 2 MB). Common categories are ready; managers can add their own.
- **Monthly expenses**: tick "Repeats every month" and the expense is suggested each month. A banner lists any not yet added, and **Add them** records them with one tap.
- **Voiding**: a wrong expense is voided with a reason. It stays on the list, struck through, and is left out of every total. CSV export gives the month for Excel.
- **Profit & loss** (Money → Profit & loss): fees collected minus expenses for the month, the margin, the profit for the year so far, a 12-month chart, income by class and expenses by category. The owner's dashboard shows this month's profit.
- **Close the day** (from Fees or Expenses): cash fees a person received today minus cash they paid out, compared with the cash they count. It shows over or short and keeps a history. Owners and managers see everyone's.
- **Permissions**: "Record expenses and close the day" (Cashier and Office admin roles have it), "Void expenses; expense categories and monthly expenses", and "See profit and loss" (owner and Manager only).

## Courses (fixed-length, with batches)

For courses like "English Diploma, 6 months" that are run as intakes.

- **Course** (Classroom → Courses): name, length in months, a one-time **registration fee**, a **monthly fee**, and an optional lower **full-course price**. Changed fees apply to new enrolments only; the length is locked once students are enrolled.
- **Batches**: each intake has a start date and an optional seat limit. A batch is a class underneath, so class times, attendance, absence alerts and timetables work as usual (Edit times). Batches are listed under their course, not on the Classes page.
- **Enrolling**: pick the student and how they pay — **Monthly** (registration fee due today, then one bill per course month on the institute's due day) or **Full upfront** (registration fee plus one bill for the full price). All bills are created at once, labelled "Registration fee", "Month 3 of 6" or "Full course fee" on the fees list, receipts and reminders.
  - Joining a running batch: skip the months already passed (default) or charge all months (past ones due today).
  - Waive the registration fee or give a % discount; a reason is required and shown on the roster.
  - The parent can be sent the payment plan and class times by WhatsApp, SMS or email.
- **Payments**: "Record payment" on the batch roster or the student profile takes one amount and pays the oldest course bills first, one receipt per bill. The normal Fees page works too.
- **Move batch**: unpaid months not yet due move to the new batch; the registration fee is not charged again.
- **Leave course**: future unpaid bills are cancelled; bills already due stay as arrears.
- **Complete batch**: marks everyone as completed and takes the batch off attendance.
- The dashboard shows batches starting in the next 45 days; Profit & loss splits income into monthly class fees, course fees and registration fees. "Create monthly fees" skips course batches.

## Deleting a sign-up (admin)

On a client that never entered its activation code, the admin can use **Delete this sign-up** (under "Waiting for activation"). Type the institute name to confirm and add a reason. The institute, its owner login and everything under it are removed permanently, and the deletion stays in the admin log. Active clients and clients with plan payments on record cannot be deleted; pause them instead.

## Student IDs

Every student gets an ID the first time they join a class or course, for example **TSDM0001**:
2 letters for the institute (Settings → Student ID letters; default from the institute name), 2 letters for the class or course they first joined (the "ID letters" field on the class or course; default from its name), and a running number for the institute. The ID stays the same when the student joins more classes, moves batch, or when the letters are changed later. Students already enrolled get IDs the first time the Students page is opened.
IDs show on the student list and profile, fees, course rosters and receipts, and both the Students and Fees searches find students by ID.

## Messages to parents

- **Send a message** (Reminders → Send a message): write a message in English and, optionally, Tamil, and send it to all active students, students with overdue fees, one class or course batch, or chosen students. It goes by each parent's chosen ways (WhatsApp, SMS, email), only to parents who agreed to messages. SMS counts against the plan's allowance. The last 10 sent messages are listed.
- **Message wording** (Reminders → Message wording): replace the built-in text of the automatic messages (fee reminders, overdue notices, absence alerts, class times, time changes, course enrolment) in English and Tamil. An empty box uses the built-in wording shown in it.
- Words in curly brackets are filled in for each student: `{student}`, `{student_id}`, `{parent}`, `{class}`, `{amount}`, `{date}`, `{time}`, `{times}`, `{plan}`, `{institute}`.

## Emailed receipts

After every payment (Fees page, course "Record payment", or the student profile) the parent gets an email with the receipt number, amount, what it was for, what is still due, and a link to view or print the receipt without signing in. A course payment that covers several bills sends one email listing each receipt.
- Sent through the n8n "parent reminders" workflow like other messages (within about 10 minutes, 7am–11pm). The email subject comes from the app (`subject` in `/api/automation/pending`).
- Goes to the parent email even if the parent did not agree to reminders, because it is part of the payment. Turn it off in Settings → "Email the receipt to the parent after each payment".
- Set `APP_URL` so the links use your public address (otherwise the address the staff member used is taken).
- Receipt links are signed (`/r/<id>.<signature>`); a changed link does not open.

## Student details

Optional on the student form (and as CSV import columns `dob`, `student_email`, `whatsapp`, `address`, `city`, `country`): date of birth (the profile shows the age), student email, address, city and country, and a **WhatsApp number** if it differs from the parent phone. WhatsApp messages and the profile's WhatsApp button use that number; numbers outside Sri Lanka are written with + and the country code.

## Editing or deleting a fee

On the Fees page, a fee nothing has been paid towards has a ⋯ button (for staff with "Create monthly fees and change fees"): change its amount or due date, or delete it (for example a fee billed by mistake). Waiting reminders for it are cancelled and made again with the new details. A fee with any payment cannot be changed — void the payment first; a fee with a voided payment can be edited but not deleted, so the record stays.

## Paying in part

- Monthly class fees, course month fees and registration fees can be paid in part. On the Fees page the **½** button fills in half the balance (press again for the full balance).
- When paying less than the balance on the Fees page, an optional "Balance due by" date appears: set it to give the rest a new due date (reminders follow the new date). Leave it as it is to keep the current due date.
- A student who chose **Full upfront** for a course pays the full course fee in one go: the amount is locked on the Fees page, and a smaller amount is refused (also for "Record payment" on the course pages).
- Receipts (page, print and email) show the fee's due date and the balance left on it. The receipt email also gives the total still to pay and the next payment with its due date.

## Email design (HTML emails)

Reminders → **Email design**. Available on the Institute and Centre plans and during the free trial; on the Teacher plan emails are sent as plain text.
- **Ready-made designs**: Clean (default), Colour banner, Friendly card, Formal letter, or Plain text. Each shows a preview with your logo and details; **Send me a test** emails a sample to you through n8n.
- **Your templates** (separate editor, up to 20): write or paste HTML, or **Copy and edit** a ready-made design, with a live computer/phone preview. Words in double curly brackets are filled in: `{{body}}` (the message, required), `{{subject}}`, `{{institute}}`, `{{logo}}`, `{{logo_url}}`, `{{tagline}}`, `{{phone}}`, `{{address}}`, `{{year}}`. Scripts, forms and click handlers are removed.
- Every email to parents (reminders, receipts, course enrolment, your messages) is sent with the design as HTML plus the plain text. The logo in emails is served from `/l/<institute id>`, so set `APP_URL`.
- n8n: the "parent reminders" workflow's Send email step sends `html` (or the plain message wrapped in simple HTML) and `text`.

## Payment receipt messages (all plans)

- Settings → "After each payment, send the receipt to the parent by": **Email** (default), **WhatsApp** (default), **SMS**. Email goes to the parent email; WhatsApp and SMS only to parents who chose that way and agreed to messages (WhatsApp uses the WhatsApp number if set). SMS counts against the plan allowance.
- Reminders → Message wording → **Payment receipt**: write your own email, WhatsApp and SMS text, in English and Tamil. Empty boxes use the built-in wording shown in them. Words: `{student}`, `{student_id}`, `{parent}`, `{amount}`, `{date}`, `{receipt_no}`, `{class}`, `{for}`, `{balance}`, `{due_date}`, `{balance_line}`, `{total_due}`, `{next_amount}`, `{next_due}`, `{summary}`, `{receipts}`, `{link}`, `{institute}`.

## Invoice design (PDF receipt)

Fees → **Invoice design** (Institute and Centre plans, and the 14-day free trial; on the Teacher plan the receipt is sent as a message without the PDF). The PDF invoice parents receive with the receipt email after each payment shows the PAID / PART PAID seal, what was paid, the balance and its due date.
- **Ready-made designs**: Classic (default), Modern, Minimal, Bold banner — preview, **Sample PDF**, **Use this**, or **Copy and edit**.
- **Your designs** (separate editor, up to 20): HTML for an A4 page with a live preview (part paid / paid in full). Words: `{{logo}}`, `{{institute}}`, `{{tagline}}`, `{{address}}`, `{{phone}}`, `{{receipt_no}}`, `{{date}}`, `{{student}}`, `{{student_id}}`, `{{parent}}`, `{{class}}`, `{{for}}`, `{{fee}}`, `{{paid}}` (required), `{{paid_before}}`, `{{total_paid}}`, `{{balance}}`, `{{due_date}}`, `{{method}}`, `{{status}}`, `{{balance_note}}`, `{{seal}}`, `{{year}}`. Parts shown only sometimes: `{{#if_balance}}…{{/if_balance}}` (only when something is still owed — the sample designs show the next due date this way) and `{{#if_paid}}…{{/if_paid}}` (only when paid in full). `{{due_date}}` is empty when nothing is owed.
- "Attach the PDF invoice to receipt emails" (on by default). n8n downloads the PDF from a signed link (`/p/<ids>.<signature>`) and attaches it. Staff can also download it from any receipt ("Download PDF invoice").
- PDFs are made with headless Chromium (`puppeteer-core` + `@sparticuz/chromium`, Linux x64). On other systems set `CHROME_PATH` to a Chrome/Chromium binary. Noto Sans and Noto Sans Tamil fonts are built in, so Tamil names print correctly.

## Day-end summary to the owner

When a staff member closes the day (Close the day), the owner gets a summary through n8n:
- **Email** to the owner's login email with a **PDF** attached: cash received, paid out, expected and counted, over/short, the note, every payment the staff member recorded that day (receipt, student, what for, method, amount, totals by method) and every expense.
- **WhatsApp** to the institute mobile (from sign-up) with the same figures and a link to the PDF.
Closing the same day again sends an updated summary. The PDF link is signed (`/d/<id>.<signature>`). Listed under Reminders as "Day-end summary".

## Teachers (phase 1, all plans)
Teacher limits (active teachers): Teacher plan 1, Institute 10, Centre 20 when paid monthly and unlimited when paid yearly (12+ months), free trial 20. Set in `lib/plan-data.json` (`teachers`, `teachersYearly`); the period comes from the last plan activation (`institute.plan_months`).
Menu: Classroom → Teachers (needs the "See teachers" permission; "Add and edit teachers" to change them; both are in Office admin).
- **Profiles**: name, subjects, phone, WhatsApp, email, qualifications, and private details (NIC, bank account, notes) that only staff who can edit teachers see.
- **Classes**: give a teacher classes or course batches from their page, or from the class/batch page. If the times clash with another of their classes on the same day, it is refused with the clash shown; tick "Assign anyway" to keep both.
- **Weekly timetable** on each teacher's page, with hours per week and this month's held / cancelled / substitute counts.
- **Teacher login**: "Give login" creates a staff login with the Teacher role (counts against the plan's staff limit), or link an existing staff login. With "Sees only their own classes and students" on (default), the teacher sees only their classes, batches, students and attendance, and gets a **My timetable** page with today's classes.
- **Class log**: saving attendance marks the class as held (by the teacher who took the roll, or the class's only teacher). On the attendance page you can record a substitute ("Taken by another teacher?") or cancel the class with a reason; for today or later, parents get a "Class cancelled" message (kind `cancelled`, by their chosen channels). Undo is available.

## Wrong-password protection
Kept in the database (`login_failure`, `app_user.locked_until`), so restarts don't reset it. Rules are in `lib/login-guard.ts` (`RULES`):
- Counted per account (email), whatever the network: after **3** wrong tries the user must wait **30 seconds** between tries, after **5** wait **5 minutes**. Even the right password waits. Wrong tries older than 1 hour are forgotten; a successful sign-in clears them.
- At **3** wrong tries the account holder gets a security alert by email (kind `security`); for the owner also by WhatsApp to the institute mobile.
- At **10** wrong tries sign-in is locked for **1 hour** and an email with an unlock link (`/unlock/<token>`, valid 24 hours, once) lets the real user set a new password; this also signs out other devices. WhatsApp never carries the link.
- Per network: 30 wrong tries in 15 minutes (any emails) makes that address wait 15 minutes.
- The platform admin's "Reset password" also clears the lock.
Set `APP_URL` so the unlock link uses your domain. The n8n workflow needs no change (security alerts go through the same message queue).
