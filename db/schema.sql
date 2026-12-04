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

CREATE OR REPLACE VIEW invoice_balance WITH (security_invoker = true) AS
  SELECT i.*, COALESCE(p.paid,0)::bigint AS paid_cents, (i.amount_cents - COALESCE(p.paid,0))::bigint AS balance_cents
  FROM invoice i LEFT JOIN (SELECT invoice_id, SUM(amount_cents) paid FROM payment WHERE NOT voided GROUP BY invoice_id) p
    ON p.invoice_id = i.id;

DO $$ DECLARE t text; col text; BEGIN
  FOREACH t IN ARRAY ARRAY['institute','app_user','student','class','enrolment','attendance','invoice','payment','message'] LOOP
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
GRANT UPDATE (name, phone, due_day, remind_before, receipt_seq, requested_plan, requested_at) ON institute TO tcm_app;
REVOKE ALL ON platform_admin, platform_setting, billing_record, admin_log FROM tcm_app;
REVOKE UPDATE (last_login_at) ON app_user FROM tcm_app;
