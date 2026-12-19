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

## Stack

- Next.js 15 (App Router), TypeScript, Tailwind CSS 4
- Supabase: Postgres, Auth, Realtime, Storage, Row Level Security (`@supabase/supabase-js`, `@supabase/ssr`; the `supabase` CLI is a dev dependency)
- Tiptap (from Feature 2)
- Vitest for logic, Playwright for the end-to-end acceptance flows

## Setup

You need Node 20 or later and Docker. Docker runs the local Supabase stack.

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
| `NEXT_PUBLIC_SUPABASE_URL` | browser and server | Local: `http://127.0.0.1:54321` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser and server | Publishable key (or the legacy anon key). Safe to expose; RLS does the enforcement. |
| `NEXT_PUBLIC_SITE_URL` | server | Base URL for invite and sign-in links. Default `http://localhost:3000`. |
| `SUPABASE_SECRET_KEY` | E2E tests only | Secret key (or the legacy service_role key). The app does not use it yet. Never prefix it with `NEXT_PUBLIC_`. |

Later features add `LLM_PROVIDER` / `LLM_API_KEY` (Feature 4, server only).

For a hosted Supabase project, add the site URL plus `<site>/**` to Auth → URL Configuration. Then set the Magic Link email template to the contents of [`supabase/templates/magic_link.html`](supabase/templates/magic_link.html).

## Tests

```bash
npm test            # Vitest unit tests (no services needed)
npm run typecheck
npm run lint
npm run test:e2e    # Playwright; needs `npx supabase start` and .env.local
```

Before the first E2E run, install the browser with `npx playwright install chromium`. Playwright starts `npm run dev` itself, or reuses one already on port 3000. The E2E tests create fresh users for each run, so they don't depend on seed data. To sign in, they mint a magic link with the admin API and open it through the real `/auth/confirm` route. Only the mailbox step is skipped.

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
