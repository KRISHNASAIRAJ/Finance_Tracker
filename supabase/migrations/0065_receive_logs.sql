-- Migration 0065: Receive logs (lent/borrowed audit trail)
-- Every Receive action (group receive and single-entry payment) writes one
-- row here so the per-person receive log is backed up to the cloud and
-- restored on a fresh install / another device. Append-only: rows are never
-- deleted by the app; `unapplied` is the paise kept as advance credit
-- (negative balance) for that person + type. breakdown_json is a JSON array
-- of {label, date, applied} (paise applied per covered entry), stored as
-- text like credit_cards.emis_json. Amounts are integers (paise).

CREATE TABLE IF NOT EXISTS receive_logs (
    id             TEXT PRIMARY KEY DEFAULT gen_random_uuid()::TEXT,
    user_id        TEXT NOT NULL,
    person_name    TEXT NOT NULL,
    type           TEXT NOT NULL CHECK (type IN ('lent', 'borrowed')),
    amount         BIGINT NOT NULL DEFAULT 0,   -- paise received
    unapplied      BIGINT NOT NULL DEFAULT 0,   -- paise held as advance credit
    breakdown_json TEXT NOT NULL DEFAULT '[]',
    date           TEXT NOT NULL,                -- ISO timestamp of the receive
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_receive_logs_user_id ON receive_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_receive_logs_user_date ON receive_logs(user_id, date DESC);
CREATE INDEX IF NOT EXISTS idx_receive_logs_person ON receive_logs(user_id, person_name);

-- Row-Level Security: a user only ever sees their own receive logs.
ALTER TABLE receive_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "User owns receive_logs" ON receive_logs;
CREATE POLICY "User owns receive_logs" ON receive_logs
    FOR ALL USING (user_id = auth.uid()::text);

-- Realtime so other devices refresh their finance pull instantly. Best
-- effort: the table + RLS are what matter; the sync queue and the regular
-- pull cover it if the publication cannot be touched.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime')
       AND NOT EXISTS (
            SELECT 1 FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime' AND tablename = 'receive_logs'
       )
    THEN
        BEGIN
            ALTER PUBLICATION supabase_realtime ADD TABLE receive_logs;
        EXCEPTION WHEN others THEN
            RAISE NOTICE 'receive_logs: skipped supabase_realtime publication (%)', SQLERRM;
        END;
    END IF;
END $$;
