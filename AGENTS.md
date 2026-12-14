# AGENTS.md — AI Agent Governance File
## Meridian — Personal Life Tracker

> **This file is the authoritative operating manual for any AI coding agent (Claude Code, Cursor, Copilot, etc.) working on this repository.**  
> Read this file IN FULL at the start of every session before writing a single line of code.

---

## 1. Project Identity

| Field | Value |
|---|---|
| **App Name** | Meridian |
| **Type** | Personal-use app (Android-first mobile + web mirror) |
| **Platform** | React Native (Android → iOS later) + Vite/React web |
| **Backend** | Supabase Edge Functions (Deno/TypeScript) — no FastAPI (see ADR-008) |
| **Database** | PostgreSQL (Supabase-hosted), RLS on all tables |
| **Auth** | Supabase Auth / JWT (shared mobile + web) |
| **AI Layer** | Groq API — `openai/gpt-oss-120b` + `openai/gpt-oss-20b` (text), `qwen/qwen3.8-27b` (vision; Groq retires models quarterly — check deprecations if vision 404s) — free-tier friendly |
| **Notifications** | Expo Push Notifications + expo-notifications local scheduling |
| **Design** | Dark mode first — all screens implemented in dark. See `docs/DESIGN.md` |
| **Stitch Project** | https://stitch.withgoogle.com/projects/4997376971246377666 |
| **PRD Reference** | `docs/PRD.md` — read it before implementing any feature |

---

## 2. Repository Structure (Canonical)

```
krishnas-tracker/
├── AGENTS.md                  ← This file (read first)
├── CLAUDE.md                  ← Claude Code session instructions
├── COMMIT_RULES.md            ← Commit/branch conventions (incl. [AI] prefix rule)
├── README.md                  ← Repo overview + setup
├── ADR/                       ← Architecture Decision Records
│   ├── ADR-001-tech-stack.md
│   ├── ADR-002-unified-transactions.md
│   └── ... (ADR-008 = current BaaS-first architecture)
├── docs/                      ← All product/architecture reference docs
│   ├── PLAN.md                ← Feature implementation plan (v4 feature log)
│   ├── PRD.md                 ← Product Requirements Document
│   ├── ARCHITECTURE.md        ← System design & data models
│   ├── BOUNDARIES.md          ← Hard constraints & off-limits rules
│   ├── SAFETY.md              ← AI safety & data privacy guardrails
│   ├── DESIGN.md              ← UI design system, component specs, screen breakdown (Stitch-sourced)
│   ├── api-contracts.md       ← Edge function contracts
│   ├── db-schema.md           ← Full DB schema reference
│   ├── notification-flows.md  ← Notification trigger maps
│   ├── screens.md             ← Stitch screen index
│   └── Fundamental_Analysis.md
├── mobile/                    ← React Native app
│   ├── assets/                ← App icons, splash (canonical copies — no dupes at repo root)
│   ├── src/
│   │   ├── modules/           ← Feature modules (finance, garage, tasks, equity, meals, personal, career, diary)
│   │   ├── shared/            ← Shared components, hooks, utils
│   │   ├── navigation/        ← React Navigation setup
│   │   ├── store/             ← Zustand global state
│   │   └── services/          ← API clients, sync queue, notifications, backups
│   └── android/               ← Android native layer (widgets)
├── web/                        ← Web app (Vite + React + TS + Tailwind + TanStack Query + Recharts)
├── supabase/                  ← Supabase project
│   ├── config.toml             ← Supabase project config
│   ├── migrations/            ← SQL migration files (36 as of 2026-09)
│   │   ├── 0001_init.sql      ← Initial tables
│   │   ├── 0002_rls.sql       ← Row-Level Security policies
│   │   └── ...                ← Per-feature add/drop migrations (up to 0036_fixed_deposits.sql)
│   └── functions/             ← Deno Edge Functions (hold secrets)
│       ├── _shared/groq.ts     ← Shared Groq API client
│       ├── ai-tnc-query/       ← Card T&C chat (RAG)
│       ├── ai-portfolio-recommend/  ← Portfolio recs (goal-aware)
│       ├── ai-meal-log/       ← Meal photo analysis + chat manage mode
│       ├── ai-meal-suggest/   ← Meal suggestions
│       ├── ai-daily-report/   ← Evening/morning Groq reports + push
│       ├── kite-holdings-sync/ ← Kite Connect sync
│       ├── kite-callback/      ← Kite OAuth callback
│       ├── portfolio-snapshot/ ← 8:30 PM IST cron
│       └── refresh-portfolio-prices/ ← Yahoo/AMFI live quotes
├── scripts/
│   └── install-dev.ps1        ← Windows dev install script
└── .env.example               ← Required environment variables
```

### 2.1 Folder hygiene (repo stays app-only)

This repository contains **only** the Meridian app (`mobile/`, `web/`, `supabase/`, `docs/`, `ADR/`, `scripts/`, `.github/`) plus the root governance files above. Unrelated material NEVER lives here:

| Material | Goes to |
|---|---|
| Research / reference HTML & notes | `D:\Krishna-Research-Stash\research\` |
| Screenshots & loose images | `D:\Krishna-Research-Stash\screenshots\` |
| Scratch / side projects (e.g. job-agent, tools, widgets) | `D:\Krishna-Research-Stash\projects\` |
| Debug APKs & shared builds | `D:\Krishna-Research-Stash\builds\` |

No loose `.png` / `.html` / `.apk` / temp files at the repo root or in `mobile/` root. If a research file is generated during a session, save it straight into the stash folder (or move it there the same day). Release APKs are built under `mobile/android/app/build/outputs/apk/release/` (git-ignored); copy one into `builds/` only when sharing it outside git.

---

## 3. Phased Build Roadmap

All planned phases are complete. Work is now maintenance / incremental features on the `v4` branch.

| Phase | Scope | Status |
|---|---|---|
| **Phase 0** | Foundation — BaaS-first: Supabase schema + RLS + sync queue + edge function scaffolds | 🟢 100% |
| **Phase 1** | Finance Tracker: CRUD + dashboard + basic charts | 🟢 100% — 15+ screens, budgets, expected income, PayZapp |
| **Phase 2** | Vehicle Garage: fuel fills, service logs, mileage calc | 🟢 100% — multi-vehicle, 8 service types, service reminders |
| **Phase 3** | Task Manager: CRUD, subtasks, recurrence, local notifications | 🟢 100% — incl. buy/grocery lists with date reminders |
| **Phase 4** | Equity/MF Tracker: holdings, Kite integration, goals, 8:30 PM pg_cron | 🟢 100% — live prices (Yahoo+AMFI), net worth + loans + FDs |
| **Phase 5** | SMS Auto-capture — REMOVED from project | 🔴 Removed |
| **Phase 6** | AI Assistants: Card T&C chat, portfolio recommendation, meal AI, daily reports (all Groq via edge functions) | 🟢 100% |
| **Phase 7** | Personal Notes & Goals: 2026 goals, notes, recipes, diet plan | 🟢 100% |
| **Phase 8** | Meals / Career / Diary modules | 🟢 100% — meal logger + nutrition trends, quick meals, meal chat, career events, weekly diary |
| **Phase 9** | Polish: cross-module reports, offline hardening, notification reliability | 🟢 100% — CombinedReport, CI (build-apk.yml), sync queue retry+backoff+crash-safety, 4 notification channels, Android 13 POST_NOTIFICATIONS |
| **Phase 10** | Web App: full-featured website mirroring the mobile app | 🟢 100% |

---

### Phase 10 — Web App (Built)

> **Status:** 🟢 Built on the `v3` branch — `web/` directory, deployed on Netlify free tier.

A website that mirrors the mobile app: same Supabase data, same modules (Finance, Garage, Tasks, Wealth, Personal, Career, Meals, Diary), same functionality. All free resources only.

**Implementation (locked in):**
- **Stack:** Vite + React 19 + TypeScript SPA, React Router v7, TanStack Query v5, Zustand (UI-only), Tailwind CSS v4 (Tracend tokens ported to CSS variables), Recharts.
- **Reuse the existing Supabase backend as-is** — same tables, RLS policies, and edge functions (all AI calls go through `supabase.functions.invoke`). No new backend.
- **Login:** email + password via Supabase Auth (same accounts as the app — no separate user system).
- **Realtime sync:** `web/src/hooks/useRealtimeSync.ts` subscribes to Postgres changes on all 24 user tables and invalidates TanStack Query caches — mobile edits appear on web instantly and vice-versa. Requires migration `0028_realtime_publication.sql` to be pushed (`supabase db push`).
- **Free tier only:** Netlify free hosting, existing Supabase free tier, existing Groq AI.
- Mobile keeps working unchanged; web is additive.
- **Commands:** `cd web && npm run dev` (local), `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`. Env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.

---

## 4. Mandatory Conventions

### 4.1 General Rules
- **TypeScript only** — no plain JS files in mobile; all Edge Functions in Deno/TS
- All dates stored as **UTC timestamps** in DB; display in IST (Asia/Kolkata)
- All monetary amounts stored as **integers (paise/cents)** — never floats
- **Never** commit `.env` files. Use `.env.example` with placeholder values

### 4.2 Naming Conventions
| Layer | Convention | Example |
|---|---|---|
| DB tables | snake_case, plural | `transactions`, `credit_cards` |
| Supabase migrations | numbered, descriptive | `0001_init.sql`, `0004_add_vehicles.sql` |
| Edge Functions | kebab-case directory | `ai-tnc-query/`, `kite-holdings-sync/` |
| React Native screens | PascalCase + `Screen` | `FinanceDashboardScreen` |
| React Native components | PascalCase | `TransactionCard`, `DonutChart` |
| Zustand stores | camelCase + `Store` | `financeStore`, `portfolioStore` |

### 4.3 Module Boundaries
Each module owns its own:
- Screen files (`mobile/src/modules/<module>/screens/`)
- Zustand store slice (`mobile/src/modules/<module>/store.ts`)
- Supabase table(s) + RLS policies (in `supabase/migrations/`)

Modules **share** only:
- `transactions` table (via `linked_*_id` columns)
- `shared/` UI components
- `services/supabaseClient.ts` (central Supabase client)
- `services/syncQueue.ts` (central sync queue)
- Notification service

### 4.4 The Unified Transactions Spine
**CRITICAL**: Every financial event (expense, fuel fill, vehicle service, portfolio buy/sell, lending) MUST write to the `transactions` table. Do not create isolated spend tables that bypass this spine. See `docs/ARCHITECTURE.md` for the full schema.

### 4.5 UI copy — no explanations

UI text is a short label, nothing more. Never add explanatory sentences,
subtitles or "how it works" paragraphs under a field, toggle, section or
button (e.g. no "Subtracts this amount from the selected balance" under a
toggle). If a control needs explaining, the design is wrong: simplify it,
use an icon or make the state obvious instead. Applies to mobile and web.

### 4.6 Offline-First Rule
Manual data entry (expenses, fuel fills, tasks) must work with no internet. Use the local Zustand store (AsyncStorage-persisted) + central sync queue pattern; sync when connectivity returns. Do not block the UI on network calls for CRUD operations.

---

## 5. Available Commands

```bash
# --- MOBILE ---
cd mobile
npm install            # Install dependencies
npm run android        # Run on Android device/emulator
npm test               # Run Jest tests
npm run lint           # ESLint check
npm run typecheck      # TypeScript check

# --- WEB ---
cd web
npm install
npm run dev            # Local dev server
npm run typecheck && npm run lint && npm run build   # Verify

# --- SUPABASE ---
supabase login         # Authenticate CLI (once)
supabase link --project-ref rkmouoglorsnijmemmcd   # Link to project
supabase db push       # Push migrations to Supabase Postgres
supabase functions deploy <fn>    # Deploy an Edge Function
supabase secrets set KEY=VALUE    # Set Edge Function secrets
```

---

## 6. Workflow Rules for Each Session

1. **Read phase first**: Check which phase is active in this file before writing code
2. **Schema before screens**: Always define/migrate DB schema before building UI
3. **Write RLS policy before using table**: Every table read/written from mobile must have a RLS policy
4. **Test the happy path**: Write at minimum one integration test per new feature
5. **Do not modify `transactions` table structure** without updating `docs/ARCHITECTURE.md` and creating a Supabase migration
6. **All AI calls** must follow the rules in `docs/SAFETY.md` — read it before touching `supabase/functions/`
7. **Notification scheduling** must survive app kill (expo-notifications local scheduling — never JS timers) — see `docs/notification-flows.md`
8. **AppDoctor gate before shipping**: run the [AppDoctor](https://appdoctor.pages.dev/) checks over both `web/` and `mobile/` and fix every finding except the two accepted heuristics in §6.1

### 6.1 AppDoctor quality gate (appdoctor.pages.dev)

Before any commit that ships, scan `web/` and `mobile/` with the AppDoctor rules (all six categories: Security, Code quality, Dependencies, Testing, Deployment, Frontend) and re-scan after fixes until clean. The scanner runs locally in the browser — project source never leaves the device. Must-pass rules include: no private keys or hardcoded credentials (public-prefixed env vars must never carry `SECRET`/`PASSWORD`/`TOKEN`/`API_KEY` names — use e.g. `CLIENT_ID`), no `eval`/`Function`, no `dangerouslySetInnerHTML`/`innerHTML` sinks, no dynamic SQL, no wildcard CORS, no `jwt.decode`, no sensitive values in logs, no `console.log`/`console.debug` (use `console.warn` sparingly / `console.info` in edge functions), no empty `catch` blocks (log dev-only via `__DEV__` / `import.meta.env.DEV`), no TODO/FIXME, no standalone unhandled `fetch`, no repeated statements (factor into helpers), committed lockfile with exact-pinned dependency versions, real test files + test script + CI test command, build script present, `.env.example` documented, and frontend basics (title, viewport, meta description, favicon, image alt text, HTTPS links).

Accepted heuristics (low severity, −3 score points each by design): **QUAL-005** files over 500 lines and **QUAL-007** files with over 20 branches. Prefer cohesive splits (extract StyleSheets, subcomponents, domain modules, per-component chart files) over fragmentation purely to satisfy the counters. Current status (2026-12-07): web 94, mobile 94 — remaining findings are only these two rules. Never commit `.env` files; token-looking values belong in Supabase secrets / GitHub secrets only.

---

## 7. Key Risks to Keep in Mind

| Risk | Mitigation |
|---|---|
| Kite Connect API pricing | Manual holdings entry is the full fallback — already implemented |
| Android OEM battery optimization | Prompt user to whitelist app; background sync via Expo BackgroundFetch |
| Groq API costs | Gate AI calls behind usage caps; cache responses where appropriate (free tier currently covers all use cases) |

---

## 8. References (Read Before Working on Each Area)

| Area | File |
|---|---|
| Full product spec | `docs/PRD.md` |
| System design | `docs/ARCHITECTURE.md` |
| Hard constraints | `docs/BOUNDARIES.md` |
| AI safety rules | `docs/SAFETY.md` |
| UI design system + screens | `docs/DESIGN.md` ← **dark mode first; 16 canonical dark screens + 30 light legacy** |
| DB schema | `docs/db-schema.md` |
| Notification flows | `docs/notification-flows.md` |
| Screen screenshots index | `docs/screens.md` |
| Architecture decision (BaaS-first) | `ADR/ADR-008-baas-first.md` |
