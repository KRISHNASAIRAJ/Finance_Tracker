-- Migration 0061: IPO tracker decisions
-- The IPO calendar itself comes from a free public feed and is cached
-- on-device; only the user's own decisions are stored in the cloud. Every
-- application is one lot, so `lots` is fixed at 1 by the app.
-- Dates are the feed's snapshot at decision time (the live calendar is
-- refreshed separately); money is stored in paise per project convention.

CREATE TABLE IF NOT EXISTS ipo_decisions (
    id                    TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::TEXT,
    user_id               TEXT NOT NULL,
    ipo_id                TEXT NOT NULL,          -- stable feed id (normalised company name)
    ipo_name              TEXT NOT NULL,
    board                 TEXT NOT NULL DEFAULT 'Mainboard',
    open_date             DATE,
    close_date            DATE,
    allotment_date        DATE,
    listing_date          DATE,
    price_band            TEXT,
    lot_size              INTEGER,
    min_investment_paise  BIGINT,                 -- one lot at the upper band, in paise
    status                TEXT NOT NULL CHECK (status IN ('applied', 'not_interested', 'allotted', 'not_allotted')),
    lots                  INTEGER NOT NULL DEFAULT 1,
    applied_at            TIMESTAMPTZ,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One decision per user per IPO: re-deciding updates the row instead of
-- stacking duplicates across devices.
CREATE UNIQUE INDEX IF NOT EXISTS idx_ipo_decisions_user_ipo ON ipo_decisions(user_id, ipo_id);
CREATE INDEX IF NOT EXISTS idx_ipo_decisions_user_updated ON ipo_decisions(user_id, updated_at DESC);

ALTER TABLE ipo_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "User owns ipo_decisions" ON ipo_decisions FOR ALL USING (user_id = auth.uid()::text);

-- Realtime for web app parity
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'ipo_decisions'
    ) THEN
        EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.ipo_decisions';
    END IF;
END $$;
