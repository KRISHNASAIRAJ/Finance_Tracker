-- Migration 0058: Routine Essentials (Personal module)
-- Repeat-use / repurchase products (perfume, shampoo, sunscreen, ...):
-- name, category, brand/size, price (paise), product link, reminder date +
-- time, repeat cycle in days, notes, status, last purchased date.
-- Reminders are scheduled locally on the device; no server cron needed.

CREATE TABLE IF NOT EXISTS routine_essentials (
    id                  TEXT PRIMARY KEY DEFAULT (gen_random_uuid())::TEXT,
    user_id             TEXT NOT NULL,
    name                TEXT NOT NULL,
    category            TEXT NOT NULL DEFAULT 'Personal Care',
    brand               TEXT NOT NULL DEFAULT '',
    price               BIGINT NOT NULL DEFAULT 0,   -- paise (0 = no price)
    link                TEXT,                        -- optional product link
    reminder_date       DATE,                        -- optional reminder day
    reminder_time       TEXT NOT NULL DEFAULT '09:00', -- local HH:mm
    repeat_days         INTEGER NOT NULL DEFAULT 0,  -- 0 = no repeat cycle
    notes               TEXT,                        -- optional extra information
    status              TEXT NOT NULL DEFAULT 'Using',
    last_purchased_date DATE,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_routine_essentials_user_id ON routine_essentials(user_id);
CREATE INDEX IF NOT EXISTS idx_routine_essentials_reminder ON routine_essentials(user_id, reminder_date);

ALTER TABLE routine_essentials ENABLE ROW LEVEL SECURITY;
CREATE POLICY "User owns routine_essentials" ON routine_essentials FOR ALL USING (user_id = auth.uid()::text);

-- Realtime for web app parity
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'routine_essentials'
    ) THEN
        EXECUTE 'ALTER PUBLICATION supabase_realtime ADD TABLE public.routine_essentials';
    END IF;
END $$;
