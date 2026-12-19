-- Migration 0063: Sleep settings sync
-- Sleep reminder time + auto-tracker config lived only in on-device
-- AsyncStorage (zustand persist), so edits never reached the cloud or
-- the web app. Store them in user_settings as one JSON blob, same
-- pattern as habit_defs / career_goals_json (0040) and
-- service_reminder_json (0062).

ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS sleep_settings_json TEXT;
