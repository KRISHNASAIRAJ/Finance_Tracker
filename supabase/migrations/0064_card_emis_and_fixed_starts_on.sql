-- 0064: card EMIs live on the card row (emis_json, a JSON array of
-- {id,label,amountPaise,frequencyMonths,startMonth,installmentsTotal});
-- auto-posted EMI charges are ordinary transactions linked to the card.
-- starts_on lets a fixed expense exist before it is due (e.g. the Edelweiss
-- SIP starting 2027-01-01) without faking a "paid" month.
alter table public.credit_cards
  add column if not exists emis_json text not null default '[]';

alter table public.fixed_expenses
  add column if not exists starts_on timestamptz;
