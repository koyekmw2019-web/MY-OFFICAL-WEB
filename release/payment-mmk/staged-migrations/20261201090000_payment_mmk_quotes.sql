-- STAGED ONLY. Never apply to a hosted database without explicit approval.
-- Existing JPY rows and original amount_yen remain unchanged.
BEGIN;
ALTER TABLE exam_payment_requests ADD COLUMN IF NOT EXISTS payment_quote JSONB;
CREATE UNIQUE INDEX IF NOT EXISTS exam_payment_quote_unique
  ON exam_payment_requests ((payment_quote->>'id'))
  WHERE payment_quote IS NOT NULL;
COMMIT;
