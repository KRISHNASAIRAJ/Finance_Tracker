-- Migration 0066: Receivables cashback (lent/borrowed percentage deductions)
-- `cashback` (paise) records how much was deducted from an entry's original
-- bill via a -5% / custom-% action in the add/edit sheet. It is informational
-- only: NOT included in `amount` (the payable total), never written to the
-- receive log, and excluded from every outstanding/total calculation. The
-- share message surfaces it next to the total ("not included in total").
-- Existing rows default to 0.

ALTER TABLE receivables
    ADD COLUMN IF NOT EXISTS cashback BIGINT NOT NULL DEFAULT 0;

COMMENT ON COLUMN receivables.cashback IS 'Paise deducted via -% actions; not included in amount/total, never in receive log.';
