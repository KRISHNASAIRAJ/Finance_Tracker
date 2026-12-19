# Meridian Web — Implementation Patterns (for AI agents)

This file is the reference for building pages in `web/`. Read it fully before writing any page.

## Stack

- Vite + React 19 + TypeScript, React Router v7, TanStack Query v5, Tailwind v4, Recharts.
- All money is stored in **paise (integers)** — display divides by 100. Never floats.

## Design language (OxygenOS dark — Spendee overview layout, Bartenderfy hierarchy)

Dark only, always. Tokens are the exact port of `mobile/src/shared/theme/meridian.ts` (see `index.css` @theme): canvas `#0A0A0C`, card `#131316`, raised `#1B1B20`, hairline `#26262C`, text `#F2F2F4` / dim `#8E8E96`. Semantic accents by meaning only: mint `#3EE6B0` good/income, red-soft `#FF4D66` attention/expense, sky `#4DA3FF` bank money, amber `#FFB547` warning, violet `#9B8CFF` investments/sleep/AI. `color-scheme: dark` is forced in CSS + index.html so native date/time/select popovers stay dark.

- Layout (Spendee synced overview): left `Sidebar` (w-60) with brand, module nav, live Accounts balances, user footer; sticky `Topbar` with back/title, **live sync pill**, functional search (Ctrl+K `CommandPalette`, pages in `COMMAND_PAGES`), notification bell with due-count badge, mint "Add transaction" pill; floating `BottomNav` below lg (the sidebar hides there); content `max-w-6xl`.
- Hierarchy (Bartenderfy, translated to OxygenOS type): `.eyebrow` caps kicker + `PageHeader` (28px medium title, optional `eyebrow` prop) + `.display-title` hero on Home. Pill CTAs everywhere (`Button` is `rounded-full`).
- Motion (LottieFiles motion-design-skill, Corporate/Premium instrument personality): ONE signature easing ease-out-expo `[0.22,1,0.36,1]`; durations press 140ms · card rise 300ms · chart draw 1200–1300ms; stagger ≤500ms total; overshoot ~0%. `prefers-reduced-motion` collapses entrances (framer `useReducedMotion` in charts/`AnimatedNumber`).
- Data readouts: `tnum` class (tabular numbers), medium weight, `tracking-tight`.
- Pages are wrapped in a root div with `className="fade-up space-y-5"`.
- Header: `PageHeader` (title + subtitle + action + optional eyebrow). Buttons: `Button` from ui/Button.
- Cards: `Card` + optional `CardHeader`/`CardBody` from ui/Card. `IconTile` (tinted rounded square) + `StatCard` from ui/Shared.
- Money formatting: `paiseToRupees(paise)` → `₹1,234`, `paiseToRupeesCompact(paise)` → `₹1.2L`, `paiseToRupeesDetailed(paise)` → `₹1,234.00` from lib/format.
- Dates: `formatDate(iso)`, `formatDateTime(iso)` from lib/format; `toInputDate(iso)`/`fromInputDate(str)` from lib/istDate.
- Toasts: `toast.success(msg)` / `toast.error(msg)` from components/ui/Toast.
- Category icons/colors: `getCategoryIcon(name)` (returns a Lucide component) + `getCategory(name).color` from lib/categoryMap.
- Modal: `Modal` (open/onClose/title/footer, `wide` prop) and `ConfirmDialog` (open/onClose/onConfirm/title/message) from components/ui/Modal.
- Form fields: `Field.Input`, `Field.Textarea`, `Field.Select` (options prop) from components/ui/Field — raised surface, violet focus ring.
- Loading: `Skeleton` (className), `LoadingSpinner`, `EmptyState` (icon/title/subtitle/action) from components/ui/Shared.
- Charts: `TrendArea` (data: {label,value}[], color, height, formatter) hero draw 1300ms; `TrendBars` custom wave bars (35ms stagger, hover scrub tooltip); `GroupedBars` Spendee cash-flow pairs ({label,inflow,outflow}); `Donut` (data: {name,value,color}[]) 1000ms sweep; `TrendLine` — all from components/charts/Charts, tooltips use Oxygen surfaces + `.chart-tip` 120ms settle.

## Data access

- `const { user } = useAuth()` → `userId = user?.id ?? ''` (from hooks/useAuth).
- Every page gets its data with a TanStack Query hook from `hooks/data/` — NEVER call supabase directly in pages.
- The pattern for forms: keep local state, on submit call `mutation.mutateAsync(...)`, `toast.success(...)`, `navigate(...)`; wrap in try/catch with `toast.error`.
- Query hooks are auto-invalidated by mutations, so lists update automatically.

### Available hooks (hooks/data/*)

| Hook file | Exports |
|---|---|
| useTransactions.ts | useTransactions(userId), useCreateTransaction(userId), useUpdateTransaction(userId) (→ mutates `{ id?, row }`), useDeleteTransaction(userId), usePayCardBill(userId) |
| useBankAccounts.ts | useBankAccounts, useCreateAccount, useUpdateAccount, useDeleteAccount |
| useCreditCards.ts | useCreditCards, useCreateCard, useUpdateCard, useDeleteCard |
| useReceivables.ts | useReceivables, useCreateReceivable, useUpdateReceivable, useDeleteReceivable, useMarkReceivablePaid |
| useFixedExpenses.ts | useFixedExpenses, useCreateFixedExpense, useUpdateFixedExpense, useDeleteFixedExpense |
| useMisc.ts | usePayzappLoads, useCreatePayzappLoad, useDeletePayzappLoad, useExpectedIncomes, useUpsertExpectedIncome, useDeleteExpectedIncome, useUserSettings, useSetMonthlyBudget, usePortfolioActionPlan, useSavePortfolioActionPlan |
| useGarage.ts | useVehicles, useUpsertVehicle, useDeleteVehicle, useFuelFills, useUpsertFuelFill, useDeleteFuelFill, useMaintenanceLogs, useUpsertMaintenance, useDeleteMaintenance |
| useTasks.ts | useTasks, useCreateTask(userId) (input {title,description?,priority,dueDate,subtasks:string[],recurrence}), useUpdateTask (input {id,title,description?,priority,dueDate,subtasks:Subtask[],recurrence}), useDeleteTask, useToggleTask (task), useToggleSubtask ({task,subtaskId}), usePurgeOldTasks |
| useInvestments.ts | useHoldings, useCreateHolding, useUpdateHolding, useDeleteHolding, useInvestmentGoals, useCreateGoal, useUpdateGoal, useDeleteGoal, usePortfolioSnapshots, useDeleteSnapshot, useRefreshPrices |
| usePersonal.ts | useGoals2026, useUpsertGoal2026, useDeleteGoal2026, useNotes, useUpsertNote, useDeleteNote, useRecipes, useUpsertRecipe, useDeleteRecipe, useDietPlans, useUpdateDietPlan({day,mealType,mealName}), useMealLogs, useUpsertMealLog, useDeleteMealLog, useWeightLogs, useUpsertWeight, useDeleteWeight, useCareerEvents, useUpsertCareerEvent, useDeleteCareerEvent, useDiaryEntries, useUpsertDiaryEntry, useDeleteDiaryEntry |
| useAI.ts | useAskCardTnC, usePortfolioRecommend, useAnalyzeMealText, useMealSuggest, useDailyReport, useAssistantParse (ai-assistant edge fn), useMealManage (ai-meal-log manageMode) |
| useLists.ts | useBuyList/useUpsertBuyItem/useDeleteBuyItem, useGroceryList/…, useEssentials/useUpsertEssential/useDeleteEssential (+ ROUTINE_CATEGORIES/STATUSES) |
| usePeopleHealth.ts | usePeople/useUpsertPerson/useDeletePerson (+ cadenceDays, nextDueAfter), useMedications/useUpsertMedication/useDeleteMedication |
| useServiceIssues.ts | useServiceIssues/useUpsertServiceIssue/useDeleteServiceIssue (garage "report at next service") |
| useRealized.ts | useRealizedTrades (read-only closed trades; P&L shown as numbers only) |
| useNotesV2.ts | useNotesV2/useNoteFolders/useUpsertNoteV2/useDeleteNoteV2/useCreateFolder — mobile NotesV2 tables; NotesPage prefers v2 when rows exist, else legacy `notes` |

Realtime: `useRealtimeSync(userId, onStatus)` — one RLS-scoped channel, debounced invalidation via `keysForTable(table, userId)` from `lib/realtimeKeys.ts` (pure, unit-tested; `note`/`folder` map to the v2 keys, `daily_reports` broad-refreshes). Tables must be on the `supabase_realtime` publication (migration 0060 added the NotesV2 tables).

### Types (src/types/index.ts)

- Transaction: { id, user_id, type: TxnType, amount, currency, date, category, notes?, source, payment_mode?, linked_card_id? }
- CreditCard: { id, user_id, name, network, ending_with, billing_day, balance, due_date, bank?, card_limit?, current_outstanding?, bill_amount?, paid_amount?, annual_charge?, annual_charge_date?, is_ltf? }
- BankAccount: { id, user_id, title, amount }
- Receivable: { id, user_id, person_name, amount, due_date, note?, type: 'lent'|'borrowed', status?, paid_amount? }
- FixedExpense: { id, user_id, name, amount, billing_day, category, last_paid_month?, due_date }
- Vehicle: { id, user_id, name, make?, model?, year? }
- FuelFill: { id, user_id, vehicle (name), date, amount, liters, price_per_liter, odometer, station?, note? }
- MaintenanceLog: { id, user_id, vehicle, date, amount, service_type, odometer?, notes? }
- Task: { id, user_id, title, description?, priority, due_date?, is_completed, completed_at?, subtasks?, recurrence? }
- Holding: { id, user_id, symbol, fund_name?, type, quantity, avg_buy_price, current_price?, current_value?, prev_close?, source, folio_number?, amc?, scheme_code?, isin?, sip_amount?, sip_day?, allocation_category? }
- InvestmentGoal: { id, user_id, goal_name, target_amount, target_date?, current_progress, priority?, notes? }
- PortfolioSnapshot: { id, user_id, date, total_value, day_change?, day_change_pct?, allocation_json? }
- Goal2026: { id, user_id, title, is_completed }
- Note: { id, user_id, title, content? }
- Recipe: { id, user_id, title, prep_time?, calories?, ingredients? (JSON string), steps? (JSON string) }
- DietPlanEntry rows: { id, day, meal_type, meal_name }
- MealLogEntry: { id, user_id, date, meal_type, items: MealFoodItem[], notes? } — items is JSON string in DB, parse before render
- WeightEntry: { id, user_id, date, weight_kg, notes? }
- CareerEvent: { id, user_id, name, date, type: 'up'|'down'|'balance', notes? }
- DiaryEntry: { id, user_id, week_year, week_number, content }

## Conventions

- Component file name: PascalCase.tsx. Page files can export multiple related pages (e.g. list + form) to keep file count manageable.
- No comments unless asked. Keep pages visually consistent with existing ones (copy spacing/styling patterns from an existing page).
- All mutations must use the provided hooks — never import supabase directly in pages.
