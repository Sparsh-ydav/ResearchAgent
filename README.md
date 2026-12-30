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

## Sign-in

Sign-in is optional for now. A visitor without a session gets a temporary guest account tied to that browser and lands straight on Projects. Guests are real users, so roles and row-level security still apply. Email sign-in at `/login` also works, and is needed to accept an invite because invites are bound to an email address. The switch is in [`src/lib/auth-mode.ts`](src/lib/auth-mode.ts).

## Interface

`/` is the public front page and needs no Supabase project. It draws the 5,000 words of a paper as dots that rearrange into a different research figure for each section. The page itself stays plain: one background, one ink, and four pigments that appear only in data. The kit is in [`src/components/site/`](src/components/site/):

- `figures.ts`: the eight figures, computed from a seed. Each project gets its own figure and colour order from its id.
- `dot-field.ts`: the WebGL dots on the front page. Without WebGL2 the page shows still figures instead.
- `live-dots.ts`: the shared movement for every live figure. It pauses off screen and in hidden tabs.
- `dot-figure.tsx`: still figures. App pages load them from `/figure/<kind>-<seed>-<large|small>.svg`, which is public, holds no user data and is cached for good.
- `home.tsx`, `site.css`: the front page, and the type, colour and layout rules shared with the app screens.

Every large figure drifts and makes room for the mouse, and the small ones on the projects page do while hovered. All motion is off under `prefers-reduced-motion`.

The type is STIX Two Text, drawn for scientific publishing, with Schibsted Grotesk for reading. Both are served from the app.

## Stack

- Next.js 15 (App Router), TypeScript, Tailwind CSS 4
- Supabase: Postgres, Auth, Realtime, Storage, Row Level Security (`@supabase/supabase-js`, `@supabase/ssr`; the `supabase` CLI is a dev dependency)
- Tiptap (from Feature 2)
- Vitest for logic, Playwright for the end-to-end acceptance flows

## Tests

Unit tests (Vitest) cover validation, redirect safety, error messages, the figures and text contrast. End-to-end tests (Playwright) cover the acceptance flows.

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
src/components/         shared UI and the figure kit
src/lib/                env, Supabase clients, validation, DB types
supabase/migrations/    SQL schema, RLS, functions (one migration per feature)
supabase/seed.sql       dev seed
tests/unit/             Vitest
tests/e2e/              Playwright
```
