# SplitMini

Expense splitter for groups: record who paid what, see who owes whom, and settle up in the fewest payments. An independent portfolio project: a small, working demo, not a commercial product.

**Live demo:** not published yet. After deployment it will be at https://nastiano.github.io/splitmini-expense-splitter/ (GitHub Pages).

## Purpose

Shows money handled correctly (whole minor units, no float errors, parts that always add up), a balance engine with a minimal-transfers settlement, and a database design where the totals cannot be made inconsistent.

## Key features

- **Groups** of 2 to 12 people, in one of 8 currencies (USD, EUR, GBP, CLP, MXN, ARS, BRL, JPY). Amounts follow the currency's decimals: CLP and JPY take whole amounts only.
- **Expenses** with a payer, a date and a split: equally between the chosen people, or by exact amounts (the page shows what is left to assign and refuses a wrong total). When an equal split does not divide exactly, the extra cents go to different people from one expense to the next.
- **Balances** per person (paid minus owed) with text and colour, never colour alone.
- **Settle up:** the fewest payments that clear every balance (at most people − 1). "Record payment" turns a suggestion into a real entry; the suggestions disappear when everyone is even.
- **History:** expenses and payments, newest first, with confirmed deletion. Balances are recalculated from the entries, so deleting one corrects everything.
- **People:** add people at any time; a person who appears in an expense or payment cannot be removed.
- Light, dark and system theme; English and Spanish; labelled controls, keyboard-operable tabs, visible focus.
- No invented data: the app starts empty. A clearly marked example group is created only when you press "Load example group".

## Screenshots

![SplitMini balances on desktop](docs/screenshot.webp)

![SplitMini expenses on a phone](docs/screenshot-phone.webp)

The screenshots show the invented example group (loaded with its button) in the production build. Its dates are relative to the day it is loaded.

## Technology stack

React 19, TypeScript, Vite, Tailwind CSS 4. Two storage options behind one interface:

- **Local mode** (default, no configuration): everything in the browser's `localStorage`.
- **Live mode:** [Supabase](https://supabase.com) (PostgreSQL + Row Level Security + anonymous sign-in), enabled by setting `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` at build time. Each visitor gets a private anonymous workspace.

No Spring Boot, no Redis, no server code of its own.

## Architecture

```
src/lib/money.ts      amounts as whole minor units: parse, format, decimals per currency
src/lib/split.ts      equal split with rotating leftover cents, custom-share check
src/lib/balances.ts   net balance per person, minimal settlement transfers
src/lib/rules.ts      one set of validation rules, used by both repositories
src/lib/repository.ts the Repository interface, LocalRepository and SupabaseRepository
src/hooks/useSplit.ts loading, hash routing (#/g/<id>), actions with readable error messages
src/components/       forms, panels (expenses, balances, people), frame bar, theme toggle
supabase/migrations/  schema, constraints, limits, RLS policies, add-expense function
supabase/test/        RLS tests, run on a throwaway local PostgreSQL
```

Data model: `groups` → `members`; `expenses` (a payer, an amount, a date) → `shares` (one row per person who owes). A payment is an expense of kind `payment` with one share: the person who received the money.

Design choices:

- **Integer money.** Amounts are `bigint` in the database and whole numbers in the app. Typed amounts are parsed from text, never through floats.
- **Totals that cannot drift.** `splitmini_add_expense()` checks that the shares add up to the amount and inserts the expense and its shares in one transaction. Clients have no insert rights on expenses or shares, only that function. Composite foreign keys keep the payer and every share inside the expense's own group.
- **Row Level Security.** Every table is filtered by `owner_id = auth.uid()`; clients cannot set `owner_id`.
- **Limits** (to keep a public demo bounded), enforced by triggers: 10 groups per user, 12 people per group, 500 entries per group.
- **Balances are derived**, not stored, so they cannot disagree with the history.

## Installation

```bash
npm install
npm run dev
```

To use Supabase instead of the browser's storage, create a project, apply `supabase/migrations/*.sql`, enable anonymous sign-ins, and copy `.env.example` to `.env` with the project URL and the **publishable** key. Never put a secret or service-role key in this app.

| Command | What it does |
| --- | --- |
| `npm run build` | type-check and production build |
| `npm run lint` | oxlint |
| `npm run typecheck` | `tsc -b` |
| `npm test` | Vitest: money, splitting, balances, rules, repositories, UI |
| `npm run test:e2e` | Playwright, desktop and phone, on the production build |
| `npm run test:rls` | applies the migration to a throwaway local PostgreSQL and runs the RLS tests |

## Tests

Run on 2026-12-19: lint, type-check and build clean; 50 unit and component tests (including 300 randomised settlement cases that check every balance ends at zero); 10 Playwright tests (5 scenarios on desktop and on a phone viewport); the RLS suite passes on PostgreSQL 16 with a minimal stand-in for Supabase's roles and `auth.uid()`.

**Not verified:** a real Supabase project. `SupabaseRepository` is covered only by its row mapping tests and by the SQL tests; the sign-in and the calls through the Supabase client have not been run against a live project.

## Deployment

`.github/workflows/deploy.yml` builds and publishes to GitHub Pages (Settings → Pages → Source: GitHub Actions). Without Supabase variables the published demo runs in local mode. To publish in live mode, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as repository variables.

## Limitations

- Groups belong to one browser (local mode) or one anonymous workspace (live mode). There is no sharing with other people, no accounts and no sync between devices: the people in a group are names, not users.
- Expenses cannot be edited, only deleted and added again.
- No currency conversion: one currency per group.
- Creating a group in live mode is two requests (group, then people), not one transaction; if the second fails the empty group is removed again.
- Deleting a person who has entries is not allowed, to keep the history exact.

## Licence

MIT (see `LICENSE`). Third-party packages: `THIRD_PARTY_NOTICES.md`.
