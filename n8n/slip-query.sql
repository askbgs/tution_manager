-- Used by the n8n "Payment slip processor" workflow (Postgres node, as the n8n_slips login).
-- $1 code, $2 Drive file id, $3 file link, $4 file name, $5 payer name, $6 amount in cents (or ''),
-- $7 paid date YYYY-MM-DD (or ''), $8 reference, $9 bank, $10 everything the AI read, as JSON
WITH r AS (
  UPDATE plan_request SET status = 'slip_received', updated_at = now()
   WHERE upper(code) = upper($1) AND status IN ('requested','sent','slip_received')
  RETURNING id
)
INSERT INTO payment_slip (code, request_id, file_id, file_url, file_name, payer_name, amount_cents, paid_on, reference, bank, extracted)
VALUES (upper(NULLIF($1, '')), (SELECT id FROM r), $2, $3, $4, NULLIF($5, ''), NULLIF($6, '')::bigint, NULLIF($7, '')::date, NULLIF($8, ''), NULLIF($9, ''), $10::jsonb)
ON CONFLICT (file_id) DO NOTHING
RETURNING id, request_id
