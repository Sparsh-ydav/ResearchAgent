# ResearchMate: collaboration layer

ResearchMate lets a professor supervise a student's research paper. This repository holds the collaboration layer: projects and invites, a shared workspace, anchored comments, AI suggestions that need approval, version history, and the viva voce evidence package.

Paper search, plagiarism checking and journal matching are out of scope.

## Build status

| # | Feature | Status |
|---|---------|--------|
| 1 | Auth & projects (magic link, projects, invites, RLS, hash-chained activity log) | Done |
| 2 | Shared workspace (sections, Tiptap, realtime presence, sources, progress) | Not started |
| 3 | Anchored comments and notifications | Not started |
| 4 | AI suggestions with professor approval | Not started |
| 5 | Version history | Not started |
| 6 | Viva voce package | Not started |

## Sign-in is temporarily optional

For now, nobody has to sign in. A visitor without a session gets an anonymous Supabase session, a temporary guest account tied to that browser, and lands straight on Projects. Row-level security and roles still apply, because guests are real Supabase users. Email sign-in at `/login` still works.

Limits while this is on:
- A guest account disappears if the browser's cookies are cleared, and its projects go with it.
- Guests can't accept invites, because invites are bound to an email. The student signs in with the invited address instead; the invite page links to that.
- On a hosted project, turn on **Authentication → Sign In / Providers → Allow anonymous sign-ins**. The local stack has it on in `supabase/config.jsonc`.

To make sign-in mandatory again, set `REQUIRE_SIGN_IN=1` (or flip the default in [`src/lib/auth-mode.ts`](src/lib/auth-mode.ts)) and turn anonymous sign-ins off.

## Interface

`/` is the public front page and needs no Supabase project. It draws the 5,000 words of a paper as dots that rearrange into a different research figure for each section. The page itself stays plain: one background, one ink, and four pigments that appear only in data. The kit is in [`src/components/superui/`](src/components/superui/):

- `figures.ts`: the eight figures, computed from a seed. Each project gets its own figure and colour order from its id.
- `dot-field.ts`: the WebGL dots on the front page. Without WebGL2 the page shows still figures instead.
- `dot-figure.tsx`: still figures. App pages load them from `/figure/<kind>-<seed>-<large|small>.svg`, which is public, holds no user data and is cached for good.
- `SuperUI.tsx`, `superui.css`: the front page, and the type, colour and layout rules shared with the app screens.

All motion stops under `prefers-reduced-motion` or the "Hold still" switch.

The fonts (STIX Two Text, Schibsted Grotesk) are downloaded by `next/font` at build time and served from the app, so the build needs internet access.

## Stack

- Next.js 15 (App Router), TypeScript, Tailwind CSS 4
- Supabase: Postgres, Auth, Realtime, Storage, Row Level Security (`@supabase/supabase-js`, `@supabase/ssr`; the `supabase` CLI is a dev dependency)
- Tiptap (from Feature 2)
- Vitest for logic, Playwright for the end-to-end acceptance flows

## Setup

You need Node 20 or later and a Supabase project. Use either a hosted project (no Docker) or the local stack.

### Option A: hosted Supabase project (development only)

Use a separate project for development. The seed creates test accounts, and the E2E tests create a new user on every run.

1. Create a project at https://supabase.com/dashboard and note its project ref (the `xxxx` in `xxxx.supabase.co`).
2. Copy `.env.example` to `.env.local`. Fill it in from Project Settings → API Keys and Data API: the project URL, the publishable key and the secret key.
3. Apply the schema. `db push` asks for the database password you set when creating the project.
   ```bash
   npx supabase login
   npx supabase link --project-ref <your-ref>
   npx supabase db push --include-seed   # leave off --include-seed if you don't want the demo accounts
   ```
4. Configure Auth in the dashboard:
   - Under **Authentication → URL Configuration**, set Site URL to `http://localhost:3000`. Add `http://localhost:3000/**` to Redirect URLs.
   - Under **Authentication → Emails → Magic Link**, paste the contents of [`supabase/templates/magic_link.html`](supabase/templates/magic_link.html).
5. Run `npm install` and `npm run dev`, then open http://localhost:3000.

Supabase's built-in email sender only delivers to members of your Supabase organization, and only a few emails per hour. To sign in with other addresses, configure custom SMTP (Authentication → Emails → SMTP). Invite links can always be copied from the project page, so invites don't depend on email.

### Option B: local stack (Docker)

```bash
npm install
npx supabase start          # first run pulls images; prints URLs and keys
cp .env.example .env.local  # then paste the keys printed by `npx supabase status`
npx supabase db reset       # applies migrations and supabase/seed.sql
npm run dev                 # http://localhost:3000
```

Sign-in links are delivered to Mailpit at http://127.0.0.1:54324. Nothing leaves your machine.

### Seed accounts

| Email | Role |
|-------|------|
| `prof.ada@researchmate.test` | Professor on "Soil Microbiome Resilience Under Drought" |
| `alice@researchmate.test` | Student on that project |
| `bob@researchmate.test` | Student who is not a member. He has a pending invite: sign in as Bob, then open http://localhost:3000/invite/seed-dev-invite-token-bob |

The fixed Bob token exists only in the dev seed. Real invite tokens are 32 random bytes, and only their SHA-256 is stored.

## Environment variables

| Variable | Where it's used | Notes |
|----------|-----------------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | browser and server | Hosted: `https://<ref>.supabase.co`. Local: `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser and server | Publishable key (or the legacy anon key). Safe to expose; RLS does the enforcement. |
| `NEXT_PUBLIC_SITE_URL` | server | Base URL for invite and sign-in links. Default `http://localhost:3000`. |
| `SUPABASE_SECRET_KEY` | E2E tests only | Secret key (or the legacy service_role key). The app does not use it yet. Never prefix it with `NEXT_PUBLIC_`. |
| `REQUIRE_SIGN_IN` | middleware | Optional. `1` sends visitors without a session to `/login` instead of making them a guest. Default: off (temporary). |
| `DISABLE_INVITE_EMAILS` | server | Optional. `1` shows invite links without emailing them. Playwright sets it for its own server. |

Later features add `LLM_PROVIDER` / `LLM_API_KEY` (Feature 4, server only).

## Tests

```bash
npm test            # Vitest unit tests (no services needed)
npm run typecheck
npm run lint
npm run test:e2e    # Playwright; needs a Supabase project and .env.local
```

Locally, Playwright drives your installed Google Chrome. If you don't have Chrome, run `npx playwright install chromium` and set `PLAYWRIGHT_CHANNEL=chromium`. Playwright starts its own dev server on port 3100 (`E2E_PORT`) with invite emails turned off, so test users with fake addresses never get mail. The E2E tests create fresh users for each run, so they don't depend on seed data. To sign in, they mint a magic link with the admin API and open it through the real `/auth/confirm` route. Only the mailbox step is skipped.

| Acceptance flow | Spec |
|-----------------|------|
| 1. Professor creates project → invites student → student accepts → both see it | `tests/e2e/01-project-invite.spec.ts` |
| 2. Live edit → comment → reply → resolve | Feature 3 |
| 3. AI suggestions approve/reject → document → viva AI log | Feature 6 |

## Schema

```mermaid
erDiagram
    AUTH_USERS ||--|| USERS : "mirrored by trigger"
    USERS ||--o{ PROJECT_MEMBERS : "member of"
    PROJECTS ||--o{ PROJECT_MEMBERS : has
    PROJECTS ||--o{ INVITES : has
    USERS ||--o{ INVITES : "created_by / accepted_by"
    PROJECTS ||--o{ ACTIVITY_LOG : "hash chain per project"
    USERS ||--o{ ACTIVITY_LOG : actor

    USERS {
        uuid id PK
        text email
        text display_name
    }
    PROJECTS {
        uuid id PK
        text title
        text description
        date deadline
        citation_style citation_style
        uuid created_by FK
    }
    PROJECT_MEMBERS {
        uuid project_id PK
        uuid user_id PK
        member_role role
    }
    INVITES {
        uuid id PK
        uuid project_id FK
        text email
        text token_hash
        timestamptz expires_at
        timestamptz accepted_at
    }
    ACTIVITY_LOG {
        bigint id PK
        uuid project_id FK
        uuid actor_id FK
        text event_type
        jsonb payload
        text prev_hash
        text hash
    }
```

Later features add `sections`, `section_versions`, `sources`, `comment_threads`, `comments` and `ai_suggestions`.

### Integrity rules

- Roles belong to a project, not an account: one person can be a professor on one project and a student on another.
- Clients never write to `project_members`, `invites` or `activity_log` directly. Writes go through `SECURITY DEFINER` functions (`create_project`, `create_invite`, `accept_invite`). Each checks the caller's role and writes to the activity log in the same transaction.
- Students can't change project settings. Nobody can delete a project, a membership or a log entry through the API.
- `activity_log` is append-only in three ways: there is no update or delete policy, table privileges are revoked, and a trigger raises on `UPDATE`, `DELETE` and `TRUNCATE`, even for the table owner.
- Each log row stores `hash = sha256(prev_hash | canonical row)`, chained per project. `select * from verify_activity_chain('<project id>')` returns every broken link, so an empty result means the chain is intact. The viva package will print the latest hash to anchor it.
- Invites are single use, bound to the invited email, and expire after 7 days. Only the token's hash is stored.

## Project layout

```
src/app/                Next.js routes (login, auth/confirm, projects, invite)
src/lib/                env, Supabase clients, validation, DB types
supabase/migrations/    SQL schema, RLS, functions (one migration per feature)
supabase/seed.sql       dev seed
tests/unit/             Vitest
tests/e2e/              Playwright
```
