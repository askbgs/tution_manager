DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='tcm_app') THEN CREATE ROLE tcm_app NOLOGIN; END IF;
  EXECUTE format('GRANT tcm_app TO %I', current_user);
END $$;

CREATE TABLE IF NOT EXISTS institute (
  id serial PRIMARY KEY, name text NOT NULL, district text NOT NULL, phone text,
  due_day int NOT NULL DEFAULT 10 CHECK (due_day BETWEEN 1 AND 28),
  remind_before int NOT NULL DEFAULT 3 CHECK (remind_before BETWEEN 0 AND 20),
  receipt_seq int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS app_user (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL, email text NOT NULL UNIQUE, password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('owner','staff')), active boolean NOT NULL DEFAULT true);

CREATE TABLE IF NOT EXISTS student (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL, parent_name text, parent_phone text, parent_email text,
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp','sms','email')),
  language text NOT NULL DEFAULT 'ta' CHECK (language IN ('en','ta')),
  consent boolean NOT NULL DEFAULT false, active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (institute_id, id));

CREATE TABLE IF NOT EXISTS class (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL, subject text, schedule text,
  fee_cents bigint NOT NULL CHECK (fee_cents >= 0), active boolean NOT NULL DEFAULT true,
  UNIQUE (institute_id, name), UNIQUE (institute_id, id));

CREATE TABLE IF NOT EXISTS enrolment (
  institute_id int NOT NULL, student_id int NOT NULL, class_id int NOT NULL,
  fee_cents bigint CHECK (fee_cents >= 0), active boolean NOT NULL DEFAULT true,
  PRIMARY KEY (student_id, class_id),
  FOREIGN KEY (institute_id, student_id) REFERENCES student (institute_id, id) ON DELETE CASCADE,
  FOREIGN KEY (institute_id, class_id) REFERENCES class (institute_id, id) ON DELETE CASCADE);

-- Weekly class times: one row per day and time (Mon=1 ... Sun=7). class.schedule keeps a text summary.
CREATE TABLE IF NOT EXISTS class_session (
  id serial PRIMARY KEY, institute_id int NOT NULL, class_id int NOT NULL,
  weekday smallint NOT NULL CHECK (weekday BETWEEN 1 AND 7), starts time NOT NULL, ends time NOT NULL CHECK (ends > starts),
  FOREIGN KEY (institute_id, class_id) REFERENCES class (institute_id, id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS class_session_class ON class_session (class_id, weekday, starts);

CREATE TABLE IF NOT EXISTS attendance (
  institute_id int NOT NULL, student_id int NOT NULL, class_id int NOT NULL,
  day date NOT NULL, present boolean NOT NULL,
  PRIMARY KEY (student_id, class_id, day),
  FOREIGN KEY (institute_id, student_id) REFERENCES student (institute_id, id) ON DELETE CASCADE,
  FOREIGN KEY (institute_id, class_id) REFERENCES class (institute_id, id) ON DELETE CASCADE);

CREATE TABLE IF NOT EXISTS invoice (
  id serial PRIMARY KEY, institute_id int NOT NULL, student_id int NOT NULL, class_id int NOT NULL,
  period date NOT NULL, due_date date NOT NULL, amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  UNIQUE (student_id, class_id, period), UNIQUE (institute_id, id),
  FOREIGN KEY (institute_id, student_id) REFERENCES student (institute_id, id),
  FOREIGN KEY (institute_id, class_id) REFERENCES class (institute_id, id));

CREATE TABLE IF NOT EXISTS payment (
  id serial PRIMARY KEY, institute_id int NOT NULL, invoice_id int NOT NULL,
  receipt_no int NOT NULL, amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  method text NOT NULL CHECK (method IN ('cash','bank','other')),
  paid_on date NOT NULL, voided boolean NOT NULL DEFAULT false,
  UNIQUE (institute_id, receipt_no),
  FOREIGN KEY (institute_id, invoice_id) REFERENCES invoice (institute_id, id));

CREATE TABLE IF NOT EXISTS message (
  id serial PRIMARY KEY, institute_id int NOT NULL, student_id int NOT NULL,
  invoice_id int, dedupe_key text NOT NULL, kind text NOT NULL,
  channel text NOT NULL, recipient text NOT NULL, body text NOT NULL,
  language text NOT NULL, params jsonb NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','sending','sent','failed','cancelled')),
  error text, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, dedupe_key),
  FOREIGN KEY (institute_id, student_id) REFERENCES student (institute_id, id) ON DELETE CASCADE,
  FOREIGN KEY (institute_id, invoice_id) REFERENCES invoice (institute_id, id));

-- Plans: a 14-day trial on sign-up, then a paid plan until paid_until (set with scripts/plan.mjs).
ALTER TABLE institute ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial','teacher','institute','centre'));
ALTER TABLE institute ADD COLUMN IF NOT EXISTS trial_ends date NOT NULL DEFAULT (current_date + 14);
ALTER TABLE institute ADD COLUMN IF NOT EXISTS paid_until date;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS requested_plan text CHECK (requested_plan IN ('teacher','institute','centre'));
ALTER TABLE institute ADD COLUMN IF NOT EXISTS requested_at timestamptz;
ALTER TABLE message ADD COLUMN IF NOT EXISTS sms_units int NOT NULL DEFAULT 0;

-- Platform admin (you): accounts, settings, payments received, and an audit log. Never visible to clients.
ALTER TABLE institute ADD COLUMN IF NOT EXISTS suspended boolean NOT NULL DEFAULT false;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS admin_note text;
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
CREATE TABLE IF NOT EXISTS platform_admin (
  id serial PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE, password_hash text NOT NULL,
  active boolean NOT NULL DEFAULT true, last_login_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS platform_setting (key text PRIMARY KEY, value text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS billing_record (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE, plan text NOT NULL, months int NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents >= 0), method text NOT NULL, reference text, paid_until date NOT NULL,
  admin_id int REFERENCES platform_admin, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS admin_log (
  id serial PRIMARY KEY, admin_id int REFERENCES platform_admin, institute_id int REFERENCES institute ON DELETE CASCADE,
  action text NOT NULL, detail text, created_at timestamptz NOT NULL DEFAULT now());

-- One row: when the n8n workflow last called the app, so the Reminders page can show it is connected.
CREATE TABLE IF NOT EXISTS automation_status (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), last_seen timestamptz, last_claimed int NOT NULL DEFAULT 0);

-- Plan upgrade requests (each with a payment reference code) and payment slips read by n8n.
CREATE TABLE IF NOT EXISTS plan_request (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  code text NOT NULL UNIQUE, plan text NOT NULL CHECK (plan IN ('teacher','institute','centre')),
  months int NOT NULL CHECK (months IN (1,12)), amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','sent','slip_received','approved','rejected','cancelled')),
  sent_at timestamptz, sent_via text, decided_at timestamptz, decided_by int REFERENCES platform_admin, decision_note text,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS payment_slip (
  id serial PRIMARY KEY, code text, request_id int REFERENCES plan_request ON DELETE SET NULL,
  file_id text UNIQUE, file_url text, file_name text, payer_name text, amount_cents bigint, paid_on date,
  reference text, bank text, extracted jsonb, received_at timestamptz NOT NULL DEFAULT now());

-- Login used only by the n8n slip workflow (set its password with N8N_DB_PASSWORD).
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='n8n_slips') THEN CREATE ROLE n8n_slips NOLOGIN; END IF;
END $$;

CREATE OR REPLACE VIEW invoice_balance WITH (security_invoker = true) AS
  SELECT i.*, COALESCE(p.paid,0)::bigint AS paid_cents, (i.amount_cents - COALESCE(p.paid,0))::bigint AS balance_cents
  FROM invoice i LEFT JOIN (SELECT invoice_id, SUM(amount_cents) paid FROM payment WHERE NOT voided GROUP BY invoice_id) p
    ON p.invoice_id = i.id;

DO $$ DECLARE t text; col text; BEGIN
  FOREACH t IN ARRAY ARRAY['institute','app_user','student','class','class_session','enrolment','attendance','invoice','payment','message','plan_request'] LOOP
    col := CASE WHEN t='institute' THEN 'id' ELSE 'institute_id' END;
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant ON %I', t);
    EXECUTE format('CREATE POLICY tenant ON %I TO tcm_app USING (%I = NULLIF(current_setting(''app.institute_id'', true),'''')::int) WITH CHECK (%I = NULLIF(current_setting(''app.institute_id'', true),'''')::int)', t, col, col);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA public TO tcm_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO tcm_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO tcm_app;
-- Plan and end dates can only be changed by the admin script, never through the app's role.
REVOKE INSERT, UPDATE, DELETE ON institute FROM tcm_app;
-- Receipt branding: logo (stored in the database, small), tagline and address.
ALTER TABLE institute ADD COLUMN IF NOT EXISTS tagline text;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS address text;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS logo bytea;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS logo_type text CHECK (logo_type IN ('image/png','image/jpeg','image/webp'));
GRANT UPDATE (name, phone, due_day, remind_before, receipt_seq, requested_plan, requested_at, tagline, address, logo, logo_type) ON institute TO tcm_app;
REVOKE ALL ON platform_admin, platform_setting, billing_record, admin_log, payment_slip FROM tcm_app;
REVOKE UPDATE, DELETE ON plan_request FROM tcm_app;
GRANT UPDATE (status, updated_at) ON plan_request TO tcm_app;
-- n8n may only find a request by code, mark it "slip received" and add a slip. Nothing else.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM n8n_slips;
GRANT USAGE ON SCHEMA public TO n8n_slips;
GRANT SELECT (id, code, status) ON plan_request TO n8n_slips;
GRANT UPDATE (status, updated_at) ON plan_request TO n8n_slips;
GRANT INSERT ON payment_slip TO n8n_slips;
GRANT SELECT (id, request_id, file_id) ON payment_slip TO n8n_slips;
GRANT USAGE ON SEQUENCE payment_slip_id_seq TO n8n_slips;
DROP POLICY IF EXISTS n8n_slips ON plan_request;
CREATE POLICY n8n_slips ON plan_request TO n8n_slips USING (true) WITH CHECK (true);
REVOKE UPDATE (last_login_at) ON app_user FROM tcm_app;

-- A parent can get messages on several channels. student.channel stays as the main one (its messages keep their old keys).
ALTER TABLE student ADD COLUMN IF NOT EXISTS channels text[];
UPDATE student SET channels = ARRAY[channel] WHERE channels IS NULL;
ALTER TABLE student ALTER COLUMN channels SET DEFAULT ARRAY['whatsapp'], ALTER COLUMN channels SET NOT NULL;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'student_channels_ok') THEN
    ALTER TABLE student ADD CONSTRAINT student_channels_ok CHECK (cardinality(channels) >= 1 AND channels <@ ARRAY['whatsapp','sms','email']::text[]);
  END IF;
END $$;

-- Account activation: a new institute must enter the code sent to its email / phone before using the app.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institute' AND column_name = 'activated_at') THEN
    ALTER TABLE institute ADD COLUMN activated_at timestamptz;
    UPDATE institute SET activated_at = created_at;   -- institutes that existed before activation codes count as activated
  END IF;
END $$;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS mobile text;
CREATE TABLE IF NOT EXISTS activation_code (
  institute_id int PRIMARY KEY REFERENCES institute ON DELETE CASCADE,
  code_hash text NOT NULL, expires_at timestamptz NOT NULL, attempts int NOT NULL DEFAULT 0,
  last_sent_at timestamptz NOT NULL DEFAULT now(), window_start timestamptz NOT NULL DEFAULT now(), sends_in_window int NOT NULL DEFAULT 1,
  sent_via text);
REVOKE ALL ON activation_code FROM tcm_app;

-- Two-step sign-in (SMS code or authenticator app). Only the server's own connection reads these; never the app role.
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS session_version int NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS user_mfa (
  user_id int PRIMARY KEY REFERENCES app_user ON DELETE CASCADE,
  method text CHECK (method IN ('sms','totp')), phone text, totp_secret text, totp_last_step bigint NOT NULL DEFAULT 0, enabled_at timestamptz,
  pending_method text CHECK (pending_method IN ('sms','totp')), pending_secret text, pending_phone text, pending_code_hash text,
  pending_expires timestamptz, pending_attempts int NOT NULL DEFAULT 0, pending_sent_at timestamptz,
  recovery_plain text, recovery_shown_until timestamptz);
CREATE TABLE IF NOT EXISTS mfa_recovery (id serial PRIMARY KEY, user_id int NOT NULL REFERENCES app_user ON DELETE CASCADE, code_hash text NOT NULL, used_at timestamptz);
CREATE INDEX IF NOT EXISTS mfa_recovery_user ON mfa_recovery (user_id);
CREATE TABLE IF NOT EXISTS login_challenge (
  token_hash text PRIMARY KEY, user_id int NOT NULL REFERENCES app_user ON DELETE CASCADE, method text NOT NULL,
  code_hash text, attempts int NOT NULL DEFAULT 0, sends int NOT NULL DEFAULT 0, last_sent_at timestamptz,
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
REVOKE ALL ON user_mfa, mfa_recovery, login_challenge FROM tcm_app;

-- Staff roles: the owner (or a manager with "team") decides which menus and actions each staff member gets.
CREATE TABLE IF NOT EXISTS staff_role (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40), permissions text[] NOT NULL DEFAULT '{}', created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, id));
CREATE UNIQUE INDEX IF NOT EXISTS staff_role_name ON staff_role (institute_id, lower(name));
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS role_id int;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'app_user_role_fk') THEN
    -- same institute only; a role in use cannot be deleted
    ALTER TABLE app_user ADD CONSTRAINT app_user_role_fk FOREIGN KEY (institute_id, role_id) REFERENCES staff_role (institute_id, id) ON DELETE RESTRICT;
  END IF;
END $$;
ALTER TABLE staff_role ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON staff_role;
CREATE POLICY tenant ON staff_role TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int);
GRANT SELECT, INSERT, UPDATE, DELETE ON staff_role TO tcm_app;
GRANT USAGE, SELECT ON SEQUENCE staff_role_id_seq TO tcm_app;

-- Expenses and profit
ALTER TABLE payment ADD COLUMN IF NOT EXISTS recorded_by int;   -- who took the money (for the day-end cash close)
CREATE TABLE IF NOT EXISTS expense_category (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 40), created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (institute_id, id));
CREATE UNIQUE INDEX IF NOT EXISTS expense_category_name ON expense_category (institute_id, lower(name));
CREATE TABLE IF NOT EXISTS recurring_expense (
  id serial PRIMARY KEY, institute_id int NOT NULL, category_id int NOT NULL, amount_cents bigint NOT NULL CHECK (amount_cents > 0),
  payee text, method text NOT NULL DEFAULT 'cash', note text, starts_month date NOT NULL, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, id), FOREIGN KEY (institute_id, category_id) REFERENCES expense_category (institute_id, id));
CREATE TABLE IF NOT EXISTS expense (
  id serial PRIMARY KEY, institute_id int NOT NULL, category_id int NOT NULL, spent_on date NOT NULL,
  amount_cents bigint NOT NULL CHECK (amount_cents > 0 AND amount_cents < 100000000000),
  payee text, method text NOT NULL CHECK (method IN ('cash','bank','online','cheque','other')), reference text, note text,
  recurring_id int, recorded_by int, created_at timestamptz NOT NULL DEFAULT now(),
  voided boolean NOT NULL DEFAULT false, void_reason text, voided_by int, voided_at timestamptz, has_file boolean NOT NULL DEFAULT false,
  UNIQUE (institute_id, id),
  FOREIGN KEY (institute_id, category_id) REFERENCES expense_category (institute_id, id),
  FOREIGN KEY (institute_id, recurring_id) REFERENCES recurring_expense (institute_id, id));
CREATE INDEX IF NOT EXISTS expense_month ON expense (institute_id, spent_on);
-- a monthly expense is added at most once a month
CREATE UNIQUE INDEX IF NOT EXISTS expense_recurring_month ON expense (recurring_id, date_trunc('month', spent_on::timestamp)) WHERE recurring_id IS NOT NULL AND NOT voided;
CREATE TABLE IF NOT EXISTS expense_file (
  expense_id int PRIMARY KEY, institute_id int NOT NULL, data bytea NOT NULL, type text NOT NULL CHECK (type IN ('image/png','image/jpeg','image/webp','application/pdf')),
  FOREIGN KEY (institute_id, expense_id) REFERENCES expense (institute_id, id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS cash_close (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE, day date NOT NULL, user_id int NOT NULL,
  received_cents bigint NOT NULL, spent_cents bigint NOT NULL, counted_cents bigint NOT NULL CHECK (counted_cents >= 0), note text,
  closed_at timestamptz NOT NULL DEFAULT now(), UNIQUE (institute_id, day, user_id));
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['expense_category','recurring_expense','expense','expense_file','cash_close'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO tcm_app', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE expense_category_id_seq, recurring_expense_id_seq, expense_id_seq, cash_close_id_seq TO tcm_app;

-- ---------- Courses: fixed-length courses run in batches (intakes) ----------
-- A course sets the fees; each batch is a class (so times, attendance and timetables work as for any class).
CREATE TABLE IF NOT EXISTS course (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL, months smallint NOT NULL CHECK (months BETWEEN 1 AND 36),
  reg_fee_cents bigint NOT NULL DEFAULT 0 CHECK (reg_fee_cents >= 0), monthly_cents bigint NOT NULL CHECK (monthly_cents >= 0),
  full_cents bigint CHECK (full_cents > 0), description text, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, id));
CREATE UNIQUE INDEX IF NOT EXISTS course_name ON course (institute_id, lower(name));
ALTER TABLE class ADD COLUMN IF NOT EXISTS course_id int, ADD COLUMN IF NOT EXISTS starts_on date, ADD COLUMN IF NOT EXISTS seats int CHECK (seats > 0);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'class_course_fk') THEN
    ALTER TABLE class ADD CONSTRAINT class_course_fk FOREIGN KEY (institute_id, course_id) REFERENCES course (institute_id, id);
  END IF;
END $$;
-- What a student agreed to pay for a course batch, and where the enrolment stands.
ALTER TABLE enrolment ADD COLUMN IF NOT EXISTS plan text CHECK (plan IN ('monthly','full')),
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','dropped','moved')),
  ADD COLUMN IF NOT EXISTS joined_on date, ADD COLUMN IF NOT EXISTS ended_on date,
  ADD COLUMN IF NOT EXISTS reg_fee_cents bigint, ADD COLUMN IF NOT EXISTS monthly_cents bigint, ADD COLUMN IF NOT EXISTS full_cents bigint,
  ADD COLUMN IF NOT EXISTS discount_note text;
-- Course bills: a registration fee, "Month 3 of 6", or the full course fee. Monthly class fees stay kind 'monthly'.
ALTER TABLE invoice ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'monthly' CHECK (kind IN ('monthly','registration','course_month','full')),
  ADD COLUMN IF NOT EXISTS seq smallint, ADD COLUMN IF NOT EXISTS of_months smallint;
ALTER TABLE invoice DROP CONSTRAINT IF EXISTS invoice_student_id_class_id_period_key;
CREATE UNIQUE INDEX IF NOT EXISTS invoice_one ON invoice (student_id, class_id, period, kind);
DROP VIEW IF EXISTS invoice_balance;
CREATE VIEW invoice_balance WITH (security_invoker = true) AS
  SELECT i.*, COALESCE(p.paid,0)::bigint AS paid_cents, (i.amount_cents - COALESCE(p.paid,0))::bigint AS balance_cents
  FROM invoice i LEFT JOIN (SELECT invoice_id, SUM(amount_cents) paid FROM payment WHERE NOT voided GROUP BY invoice_id) p
    ON p.invoice_id = i.id;
GRANT SELECT ON invoice_balance TO tcm_app;
ALTER TABLE course ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON course;
CREATE POLICY tenant ON course TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int);
GRANT SELECT, INSERT, UPDATE, DELETE ON course TO tcm_app;
GRANT USAGE, SELECT ON SEQUENCE course_id_seq TO tcm_app;

-- ---------- Student IDs (e.g. TSDM0001) and message wording ----------
-- Institute letters + class/course letters + a running number, given at the first class or course a student joins.
ALTER TABLE institute ADD COLUMN IF NOT EXISTS code text CHECK (code ~ '^[A-Z]{2}$'), ADD COLUMN IF NOT EXISTS student_seq int NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS msg_templates jsonb NOT NULL DEFAULT '{}';
ALTER TABLE class ADD COLUMN IF NOT EXISTS code text CHECK (code ~ '^[A-Z]{2}$');
ALTER TABLE course ADD COLUMN IF NOT EXISTS code text CHECK (code ~ '^[A-Z]{2}$');
ALTER TABLE student ADD COLUMN IF NOT EXISTS code text;
CREATE UNIQUE INDEX IF NOT EXISTS student_code ON student (institute_id, code) WHERE code IS NOT NULL;
-- A message written by the institute and sent to a group of parents.
CREATE TABLE IF NOT EXISTS broadcast (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE, created_by int REFERENCES app_user ON DELETE SET NULL,
  audience text NOT NULL, text_en text NOT NULL, text_ta text, recipients int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE broadcast ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON broadcast;
CREATE POLICY tenant ON broadcast TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int);
GRANT SELECT, INSERT, UPDATE ON broadcast TO tcm_app;
GRANT USAGE, SELECT ON SEQUENCE broadcast_id_seq TO tcm_app;
GRANT UPDATE (code, student_seq, msg_templates) ON institute TO tcm_app;

-- ---------- More student details, a separate WhatsApp number, and emailed receipts ----------
ALTER TABLE student ADD COLUMN IF NOT EXISTS dob date, ADD COLUMN IF NOT EXISTS student_email text, ADD COLUMN IF NOT EXISTS whatsapp text,
  ADD COLUMN IF NOT EXISTS address text, ADD COLUMN IF NOT EXISTS city text, ADD COLUMN IF NOT EXISTS country text;
-- Email subject chosen by the app (n8n falls back to its own subjects when this is empty).
ALTER TABLE message ADD COLUMN IF NOT EXISTS subject text;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS email_receipts boolean NOT NULL DEFAULT true;
GRANT UPDATE (email_receipts) ON institute TO tcm_app;

-- ---------- Email design: HTML templates for emails to parents ----------
CREATE TABLE IF NOT EXISTS email_template (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL, html text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE email_template ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON email_template;
CREATE POLICY tenant ON email_template TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int);
GRANT SELECT, INSERT, UPDATE, DELETE ON email_template TO tcm_app;
GRANT USAGE, SELECT ON SEQUENCE email_template_id_seq TO tcm_app;
-- 'plain', 'sample:<key>' or 'custom:<id>'
ALTER TABLE institute ADD COLUMN IF NOT EXISTS email_design text NOT NULL DEFAULT 'sample:clean';
GRANT UPDATE (email_design) ON institute TO tcm_app;
ALTER TABLE message ADD COLUMN IF NOT EXISTS html text;
ALTER TABLE message ALTER COLUMN student_id DROP NOT NULL;

-- How the parent is told about a payment: email (default), WhatsApp, SMS.
ALTER TABLE institute ADD COLUMN IF NOT EXISTS receipt_channels text[] NOT NULL DEFAULT '{email,whatsapp}';
UPDATE institute SET receipt_channels=array_remove(receipt_channels,'email') WHERE NOT email_receipts AND 'email' = ANY(receipt_channels);
GRANT UPDATE (receipt_channels) ON institute TO tcm_app;

-- ---------- Invoice (payment receipt) designs: the PDF sent to parents ----------
CREATE TABLE IF NOT EXISTS invoice_template (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL, html text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE invoice_template ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant ON invoice_template;
CREATE POLICY tenant ON invoice_template TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int);
GRANT SELECT, INSERT, UPDATE, DELETE ON invoice_template TO tcm_app;
GRANT USAGE, SELECT ON SEQUENCE invoice_template_id_seq TO tcm_app;
ALTER TABLE institute ADD COLUMN IF NOT EXISTS invoice_design text NOT NULL DEFAULT 'sample:classic', ADD COLUMN IF NOT EXISTS invoice_attach boolean NOT NULL DEFAULT true;
GRANT UPDATE (invoice_design, invoice_attach) ON institute TO tcm_app;
-- A file sent with an email (the PDF invoice): n8n downloads it from this signed link.
ALTER TABLE message ADD COLUMN IF NOT EXISTS attachment_url text, ADD COLUMN IF NOT EXISTS attachment_name text;

-- ---------- Teachers: profiles, the classes they take, and whether each class was held ----------
CREATE TABLE IF NOT EXISTS teacher (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE,
  name text NOT NULL, phone text, whatsapp text, email text, subjects text, qualifications text, nic text, bank text, notes text,
  active boolean NOT NULL DEFAULT true, own_only boolean NOT NULL DEFAULT true,
  user_id int REFERENCES app_user ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE (institute_id, id));
CREATE UNIQUE INDEX IF NOT EXISTS teacher_user ON teacher (user_id) WHERE user_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS class_teacher (
  institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE, class_id int NOT NULL, teacher_id int NOT NULL,
  PRIMARY KEY (class_id, teacher_id),
  FOREIGN KEY (institute_id, class_id) REFERENCES class (institute_id, id) ON DELETE CASCADE,
  FOREIGN KEY (institute_id, teacher_id) REFERENCES teacher (institute_id, id) ON DELETE CASCADE);
-- One row per class per day: held (by whom, a substitute if not the usual teacher) or cancelled (why).
CREATE TABLE IF NOT EXISTS class_held (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE, class_id int NOT NULL, day date NOT NULL,
  status text NOT NULL CHECK (status IN ('held','cancelled')), teacher_id int, extra boolean NOT NULL DEFAULT false, note text,
  recorded_by int REFERENCES app_user ON DELETE SET NULL, updated_at timestamptz NOT NULL DEFAULT now(), UNIQUE (class_id, day),
  FOREIGN KEY (institute_id, class_id) REFERENCES class (institute_id, id) ON DELETE CASCADE,
  FOREIGN KEY (institute_id, teacher_id) REFERENCES teacher (institute_id, id) ON DELETE SET NULL (teacher_id));
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['teacher','class_teacher','class_held'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO tcm_app', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE teacher_id_seq, class_held_id_seq TO tcm_app;

-- Billing period of the current plan (12+ = yearly), for the teacher limit on Centre.
ALTER TABLE institute ADD COLUMN IF NOT EXISTS plan_months int;
UPDATE institute i SET plan_months = b.months FROM (SELECT DISTINCT ON (institute_id) institute_id, plan, months FROM billing_record ORDER BY institute_id, created_at DESC) b
  WHERE b.institute_id=i.id AND b.plan=i.plan AND i.plan_months IS NULL;

-- Wrong-password protection (lib/login-guard.ts): failures per email and IP, and a temporary lock with an emailed unlock link.
CREATE TABLE IF NOT EXISTS login_failure (id bigserial PRIMARY KEY, email text NOT NULL, ip text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS login_failure_email ON login_failure (email, at);
CREATE INDEX IF NOT EXISTS login_failure_ip ON login_failure (ip, at);
ALTER TABLE app_user ADD COLUMN IF NOT EXISTS locked_until timestamptz, ADD COLUMN IF NOT EXISTS unlock_hash text, ADD COLUMN IF NOT EXISTS unlock_expires timestamptz;

-- Forgot password: a 6-digit code sent to the user's email (and the institute mobile for owners). Server connection only.
CREATE TABLE IF NOT EXISTS password_reset (
  user_id int PRIMARY KEY REFERENCES app_user ON DELETE CASCADE,
  code_hash text NOT NULL, expires_at timestamptz NOT NULL, attempts int NOT NULL DEFAULT 0,
  last_sent_at timestamptz NOT NULL DEFAULT now(), window_start timestamptz NOT NULL DEFAULT now(), sends_in_window int NOT NULL DEFAULT 1);
REVOKE ALL ON password_reset FROM tcm_app;

-- ---------- Learning (LMS): modules and lessons for a course (all its batches) or a class ----------
-- Lessons unlock by date; a student behind on fees for that class can't open lessons published after the lock date.
ALTER TABLE institute ADD COLUMN IF NOT EXISTS lms_lock_days int DEFAULT 7 CHECK (lms_lock_days BETWEEN 0 AND 90);   -- NULL: never lock
GRANT UPDATE (lms_lock_days) ON institute TO tcm_app;
CREATE TABLE IF NOT EXISTS lms_module (
  id serial PRIMARY KEY, institute_id int NOT NULL REFERENCES institute ON DELETE CASCADE, course_id int, class_id int,
  title text NOT NULL, position int NOT NULL DEFAULT 0, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, id), CHECK ((course_id IS NULL) <> (class_id IS NULL)),
  FOREIGN KEY (institute_id, course_id) REFERENCES course (institute_id, id) ON DELETE CASCADE,
  FOREIGN KEY (institute_id, class_id) REFERENCES class (institute_id, id) ON DELETE CASCADE);
CREATE TABLE IF NOT EXISTS lesson (
  id serial PRIMARY KEY, institute_id int NOT NULL, module_id int NOT NULL, title text NOT NULL, notes text, video_url text,
  publish_on date NOT NULL, created_by int REFERENCES app_user ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institute_id, id), FOREIGN KEY (institute_id, module_id) REFERENCES lms_module (institute_id, id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS lesson_module ON lesson (module_id, publish_on, id);
CREATE TABLE IF NOT EXISTS lesson_file (
  id serial PRIMARY KEY, institute_id int NOT NULL, lesson_id int NOT NULL, name text NOT NULL, size int NOT NULL, data bytea NOT NULL,
  FOREIGN KEY (institute_id, lesson_id) REFERENCES lesson (institute_id, id) ON DELETE CASCADE);
CREATE INDEX IF NOT EXISTS lesson_file_lesson ON lesson_file (lesson_id);
CREATE TABLE IF NOT EXISTS lesson_progress (
  institute_id int NOT NULL, student_id int NOT NULL, lesson_id int NOT NULL, done_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_id, lesson_id),
  FOREIGN KEY (institute_id, student_id) REFERENCES student (institute_id, id) ON DELETE CASCADE,
  FOREIGN KEY (institute_id, lesson_id) REFERENCES lesson (institute_id, id) ON DELETE CASCADE);
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['lms_module','lesson','lesson_file','lesson_progress'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS tenant ON %I', t);
    EXECUTE format($p$CREATE POLICY tenant ON %I TO tcm_app USING (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int) WITH CHECK (institute_id = NULLIF(current_setting('app.institute_id', true),'')::int)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO tcm_app', t);
  END LOOP;
END $$;
GRANT USAGE, SELECT ON SEQUENCE lms_module_id_seq, lesson_id_seq, lesson_file_id_seq TO tcm_app;
-- Student and parent portal: sign-in codes sent to a parent's or student's phone or email. Server connection only.
CREATE TABLE IF NOT EXISTS portal_code (
  contact text PRIMARY KEY, code_hash text NOT NULL, expires_at timestamptz NOT NULL, attempts int NOT NULL DEFAULT 0,
  last_sent_at timestamptz NOT NULL DEFAULT now(), window_start timestamptz NOT NULL DEFAULT now(), sends_in_window int NOT NULL DEFAULT 1);
REVOKE ALL ON portal_code FROM tcm_app;

-- ---------- Promo codes for plan payments (made on the admin Promo codes page). Server connection only. ----------
CREATE TABLE IF NOT EXISTS promo_code (
  code text PRIMARY KEY CHECK (code ~ '^[A-Z0-9_-]{3,30}$'),
  percent_off int CHECK (percent_off BETWEEN 1 AND 90), amount_off_cents bigint CHECK (amount_off_cents > 0),
  bonus_months int NOT NULL DEFAULT 0 CHECK (bonus_months BETWEEN 0 AND 12),
  plans text[], period text NOT NULL DEFAULT 'any' CHECK (period IN ('any','monthly','yearly')),
  max_uses int CHECK (max_uses > 0), starts_on date, ends_on date, active boolean NOT NULL DEFAULT true, note text,
  created_by int REFERENCES platform_admin ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (percent_off IS NULL OR amount_off_cents IS NULL),
  CHECK (percent_off IS NOT NULL OR amount_off_cents IS NOT NULL OR bonus_months > 0));
REVOKE ALL ON promo_code FROM tcm_app;
-- What a plan request was priced at: list price, the code used, money off and free months added on approval.
ALTER TABLE plan_request ADD COLUMN IF NOT EXISTS promo_code text, ADD COLUMN IF NOT EXISTS list_cents bigint,
  ADD COLUMN IF NOT EXISTS discount_cents bigint NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS bonus_months int NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS plan_request_promo ON plan_request (promo_code) WHERE promo_code IS NOT NULL;
-- How many of an institute's payments get the offer price (e.g. 2 monthly payments = first 2 months), then the normal price.
ALTER TABLE promo_code ADD COLUMN IF NOT EXISTS payments int NOT NULL DEFAULT 1 CHECK (payments BETWEEN 1 AND 24);
