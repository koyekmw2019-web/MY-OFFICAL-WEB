-- Independent customer-notification ledger. No change to payments, access or CB Pay.
CREATE TABLE IF NOT EXISTS exam_customer_email_events (
  payment_id BIGINT NOT NULL REFERENCES exam_payment_requests(id) ON DELETE RESTRICT,
  kind TEXT NOT NULL CHECK (kind IN ('received','approved','rejected','expiry_reminder','expired')),
  state TEXT NOT NULL CHECK (state IN ('sending','retry','accepted','review')),
  payload JSONB NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 1 AND 6),
  first_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  next_attempt_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  accepted_at TIMESTAMPTZ,
  provider_id TEXT,
  last_result TEXT,
  PRIMARY KEY(payment_id,kind)
);
CREATE INDEX IF NOT EXISTS exam_customer_email_retry_idx
  ON exam_customer_email_events (next_attempt_at) WHERE state IN ('sending','retry');
