-- 0062_service_reminder_settings.sql
-- Per-vehicle service-reminder intervals were device-local only. Persist
-- them (JSON: { [vehicleName]: { intervalKm, intervalMonths } }) in
-- user_settings so they sync like habit_defs / career_goals_json (0040).

ALTER TABLE user_settings
    ADD COLUMN IF NOT EXISTS service_reminder_json TEXT;
