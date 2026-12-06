-- Migration 0059: realized (closed) trades — Wealth realized P&L chart
-- Closed buy→sell lots imported from Trendlyne's P&L Statement export
-- (current holdings continue to come from Kite sync; this table only
-- stores realized profit/loss per closed trade, dated by sell date).
-- Money is stored in paise (BIGINT) per project convention.

CREATE TABLE IF NOT EXISTS realized_trades (
    id                  TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::TEXT,
    user_id             TEXT NOT NULL,
    stock               TEXT NOT NULL,
    account             TEXT,                        -- Trendlyne portfolio account name
    buy_date            DATE NOT NULL,
    buy_price_paise     BIGINT NOT NULL,             -- per-unit price x 100
    quantity            NUMERIC(15,4) NOT NULL,      -- fractional for MF lots
    cost_paise          BIGINT NOT NULL,             -- total buy cost x 100
    sell_date           DATE NOT NULL,
    sell_price_paise    BIGINT NOT NULL,             -- per-unit price x 100
    profit_paise        BIGINT NOT NULL,             -- realized P&L x 100 (may be negative)
    cagr_pct            NUMERIC(10,4),               -- as reported by Trendlyne
    source              TEXT NOT NULL DEFAULT 'trendlyne',
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_realized_trades_user_sell ON realized_trades(user_id, sell_date);

-- Natural key so re-imports from Trendlyne never duplicate a closed lot.
CREATE UNIQUE INDEX IF NOT EXISTS idx_realized_trades_natural
    ON realized_trades(user_id, stock, buy_date, sell_date, quantity, cost_paise, profit_paise);

ALTER TABLE realized_trades ENABLE ROW LEVEL SECURITY;
CREATE POLICY "User owns realized_trades" ON realized_trades FOR ALL USING (user_id = auth.uid()::text);

-- Realtime for web app parity
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'realized_trades'
    ) THEN
        EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.realized_trades';
    END IF;
END $$;
