-- Migration 0071: investment goal type (equity / MF / ETF / gold / liquid / other).
-- Descriptive only; old rows keep NULL and the app treats them as untyped.

ALTER TABLE investment_goals
  ADD COLUMN IF NOT EXISTS goal_type TEXT;
