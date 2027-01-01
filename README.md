# ResearchMate: collaboration layer

ResearchMate lets a professor supervise a student's research paper. This repository holds the collaboration layer: projects and invites, a shared workspace, anchored comments, AI suggestions that need approval, version history, and the viva voce evidence package.

Paper search, plagiarism checking and journal matching are out of scope.

## Build status

| # | Feature | Status |
|---|---------|--------|
| 1 | Auth & projects (magic link, projects, invites, RLS, hash-chained activity log) | Done |
| 2 | Shared workspace (sections, Tiptap, realtime presence, sources, progress) | Done |
| 3 | Anchored comments with unread badges | Done |
| 4 | AI suggestions with professor approval | Done |
| 5 | Version history | Done |
| 6 | Viva voce package | Done |

## Sign-in

Sign-in is optional for now. A visitor without a session gets a temporary guest account tied to that browser and lands straight on Projects. Guests are real users, so roles and row-level security still apply. Email sign-in at `/login` also works, and is needed to accept an invite because invites are bound to an email address. Signing in asks whether someone is a student or a professor: that decides what they see first, never what they may do. The switch is in [`src/lib/auth-mode.ts`](src/lib/auth-mode.ts).

A guest who signs in with a new email address keeps their projects. A signed-in person whose session ends is asked to sign in again and is never turned into a guest. “Try as a student” opens a practice project with a made-up professor, which only its owner can open and delete. Guests can create 5 projects and can't store PDF files.

## Interface

`/` is the public front page and needs no Supabase project. It draws the 5,000 words of a paper as dots that rearrange into a different research figure for each section. The page itself stays plain: one background, one ink, and four pigments that appear only in data. The kit is in [`src/components/site/`](src/components/site/):

- `figures.ts`: the eight figures, computed from a seed. Each project gets its own figure and colour order from its id.
- `dot-field.ts`: the WebGL dots on the front page. Without WebGL2 the page shows still figures instead.
- `live-dots.ts`: the shared movement for every live figure. It pauses off screen and in hidden tabs.
- `dot-figure.tsx`: still figures. App pages load them from `/figure/<kind>-<seed>-<large|small>.svg`, which is public, holds no user data and is cached for good.
- `home.tsx`, `site.css`: the front page, and the type, colour and layout rules shared with the app screens.

Every large figure drifts and makes room for the mouse, and the small ones on the projects page do while hovered. All motion is off under `prefers-reduced-motion`.

The type is STIX Two Text, drawn for scientific publishing, with Schibsted Grotesk for reading. Both are served from the app.

### Public pages

These open for everyone, signed in or not, and don't need Supabase, apart from sending a message. Every page of the site links to them from its footer.

| Page | What it does |
|------|--------------|
| `/help` | The guide for students, for professors and for everyone, with a contents list |
| `/about` | What the site is for, how the record works, and what it doesn't prove |
| `/privacy` | What is stored, where, for how long, and who can see it |
| `/terms` | The rules for using the site |
| `/contact` | A form for writing to whoever runs the site |

Their shared frame is `public-page.tsx`, and their rules are in `pages.css`, both in the kit. `/help` names buttons and labels as the app prints them, so change them together. `/privacy` has to change whenever something new is stored or sent elsewhere.

Messages from `/contact` go to the `contact_messages` table, which only the site's owner can read, in Supabase's table editor. The server adds them with `SUPABASE_SECRET_KEY`. It takes 5 a day from one address and 200 in all.

## Workspace

A project's page lists every section of the paper with its status, word count, last edit and who is viewing it. New projects start with eight standard sections. Any member can add sections, and move them with the buttons beside each one.

| Page | What it does |
|------|--------------|
| `/projects` | Your projects, and what is waiting for you in each |
| `/practice` | Opens your own practice project, to try writing as a student |
| `/projects/deleted` | Deleted projects, to restore or remove for good |
| `/projects/[id]` | Progress of every section, live |
| `/projects/[id]/paper/[sectionId]` | Students write, with autosave. Professors read the same text live and change its status |
| `/projects/[id]/paper/[sectionId]/versions` | Earlier versions, what changed between them, and restoring one |
| `/projects/[id]/sources` | PDFs, DOIs and web addresses. Professors approve or question each one, with a note |
| `/projects/[id]/read` | The whole paper in reading order, to download as a PDF or a Word document |
| `/projects/[id]/activity` | Everything recorded in the project, newest first |
| `/projects/[id]/settings` | Details, members and invites, and deleting or leaving the project |
| `/projects/[id]/viva` | Professors generate the viva package: the paper and its whole record as a PDF and a ZIP |
| `/people/[userId]` | A person's profile and recorded work. Others see only the work in projects they share |
| `/account` | Your own profile, and closing your account |

A section goes from not started to drafting, ready for review and approved. Only a professor can approve, and only the version they have on screen. Editing an approved section moves it back to drafting.

### Live editing

An edit is a list of steps, such as "insert this text here". The database keeps every step in one agreed order per section, and the browser code is in [`src/lib/sync/`](src/lib/sync/):

1. The student's browser sends its steps one second after a pause, along with the version they were made on.
2. If that is still the latest version, the database adds the steps and tells everyone who has the project open. If not, it refuses. The browser then fetches the steps it missed, replays its own on top, and tries again. Nothing is overwritten.
3. Other browsers apply the announced steps. If they missed some, they fetch them. They also ask after every reconnection.

What can go wrong, and what happens then:

- **The answer to a save is lost.** Each open editor has its own client id. The next save is refused, and the fetched steps carry that id, so the browser sees that its edits arrived and doesn't send them twice.
- **The connection drops.** The page says the text is not saved, and retries at growing intervals.
- **The tab closes or crashes.** Unsent edits are kept in the browser's storage and replayed when the section is next opened there. A Web Lock marks the edits of a tab that is still open, so a second tab leaves them alone. Web Locks need HTTPS or localhost.
- **Someone deletes the text a person is typing in.** The unsaved words are shown beside the toolbar, to copy or dismiss. Until then they are kept in the browser's storage, so they also turn up when the section is next opened there.
- **Stored text or an edit can't be read.** The page says so and stops, and saves nothing over it.

The editor, the save action and the approval check share one schema (`src/lib/sync/schema.ts`), which also runs without a browser. Postgres can't apply steps, so the server works out the new text and the database stores it with them. Before an approval, the server rebuilds the text from the first step on, and refuses if the result differs from the stored text.

### Comments

Either person selects some text and presses Comment, or Control/Command + Alt + M. The professor's text has a cursor, so it can be selected with the keyboard, but nothing they type gets in.

- A comment is tied to its words by a mark in the text that carries the thread's id, never by a position. The mark goes through the same step log as edits, but doesn't change the section's status or "last edited".
- The mark and the comment are saved together, after the sender's unsent edits. What others are typing is left alone.
- The quoted words are kept with the thread, so it still makes sense if they are deleted. Copied text doesn't take the comment along; text that is cut and pasted does.
- Unread comments are counted on the projects page, the project page, the section and the thread. A comment counts as read once its thread is open and on screen.

### AI suggestions

The student selects text within one paragraph, presses Improve and picks one of three: improve clarity, fix grammar or tighten. The AI never writes in the paper. Its answer waits beside the text until the professor approves or rejects it, with an optional note.

- The words are marked and saved like any edit first. The server then reads the passage from the stored text, not from the browser. If the request fails, the mark is taken off again.
- An answer that changes a citation, number or link is discarded.
- The professor sees which words would go and which would come. On approval, the server makes the edit from the stored suggestion, and the database checks that nothing else changes. Words that stay keep their formatting and comments.
- If the original words have changed in the meantime, the suggestion is shown as a conflict and can only be rejected.
- Decided suggestions stay in the list with the outcome, the note, and the model that wrote them.

Each request costs the site's owner money, so guests can't make them and a student can make 20 an hour. The model is Google's Gemini, set by these server-side variables. Without them, the rest of the app works and Improve says that suggestions aren't set up.

| Variable | Value |
|----------|-------|
| `AI_PROVIDER` | `gemini` (the default) |
| `AI_MODEL` | The model's name |
| `AI_API_KEY` | The key for it. Never prefix it with `NEXT_PUBLIC_` |
| `SUPABASE_SECRET_KEY` | Needed to store an answer. Only the server can, so nobody can pass off their own words as the AI's |

### Versions

A section keeps numbered versions. One is saved when:

- the student presses Save version, which first sends anything unsaved
- the status changes, which includes the first edit of an empty section
- a professor approves an AI suggestion, or the student restores an older version
- an edit is made 15 minutes or more after the first one that no version holds yet
- a suggestion or a restore is about to change text that no version holds yet

Comments never create a version. Both roles can read every version and compare it, side by side, with the one before it or with the text now. The comparison covers words, not formatting.

Only the student can restore. That adds an edit which replaces the whole section, so nothing is removed from the record. It has two side effects: comments and suggestions made since that version lose their place in the text, and words someone is typing at that moment are offered back to them as lost words.

Names of viewers come from the project's members. A member could still announce another member's id, so presence is a convenience and not evidence.

### Corrections

Mistakes can be corrected, and each correction is a new entry in the record: cancel an invite, rename a section, remove one nobody has written in, correct or withdraw a source, change your name. A corrected source needs a new review, and a withdrawn one is left out of the reference list.

The viva package also rebuilds every section and saved version from its recorded edits and says on its first page whether they match.

## Stack

- Next.js 15 (App Router), TypeScript, Tailwind CSS 4
- Supabase: Postgres, Auth, Realtime, Storage, Row Level Security (`@supabase/supabase-js`, `@supabase/ssr`; the `supabase` CLI is a dev dependency)
- Tiptap 3 and `prosemirror-collab` for the shared editor
- PDFKit and `fflate` for the viva package's PDF and ZIP
- Vitest for logic, Playwright for the end-to-end acceptance flows

## Tests

Unit tests (Vitest) cover validation, redirect safety, error messages, the figures, text contrast, word counts and the live editing logic, including two people editing at once, lost answers and reloads. Database tests (pgTAP, `npm run db:test`, against a local Supabase) check that outsiders, guests and the wrong role are refused, and that history can't be changed. End-to-end tests (Playwright) cover the acceptance flows. They use a stand-in for the AI model and never call the real one.

| Acceptance flow | Spec |
|-----------------|------|
| 1. Professor creates project → invites student → student accepts → both see it | `tests/e2e/01-project-invite.spec.ts` |
| 2. Live edit → comment → reply → resolve | `tests/e2e/04-comments.spec.ts` |
| 3. AI suggestions approve/reject → document → viva AI log | `tests/e2e/05-suggestions.spec.ts` on screen up to the document, `tests/e2e/07-viva.spec.ts` for the package |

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
    PROJECTS ||--o{ SECTIONS : has
    SECTIONS ||--o{ SECTION_STEPS : "every edit, in order"
    USERS ||--o{ SECTION_STEPS : author
    PROJECTS ||--o{ SOURCES : has
    USERS ||--o{ SOURCES : "uploaded_by / reviewed_by"
    SECTIONS ||--o{ COMMENT_THREADS : has
    COMMENT_THREADS ||--o{ COMMENTS : has
    USERS ||--o{ COMMENTS : author
    COMMENT_THREADS ||--o{ COMMENT_READS : "seen by"
    SECTIONS ||--o{ AI_REQUESTS : has
    AI_REQUESTS ||--o| AI_SUGGESTIONS : "answered by"
    AI_SUGGESTIONS ||--o| AI_SUGGESTION_DECISIONS : "decided by"
    SECTIONS ||--o{ SECTION_VERSIONS : has
    SECTION_VERSIONS |o--o{ SECTION_VERSIONS : "restored from"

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
    SECTIONS {
        uuid id PK
        uuid project_id FK
        text title
        int position
        section_status status
        jsonb content
        int version
        text steps_hash
        int word_count
        timestamptz last_edited_at
        uuid last_edited_by FK
    }
    SECTION_STEPS {
        bigint id PK
        uuid section_id FK
        int version
        jsonb step
        text client_id
        uuid author_id FK
    }
    SOURCES {
        uuid id PK
        uuid project_id FK
        source_kind kind
        text title
        text authors
        int year
        text link
        text file_path
        uuid uploaded_by FK
        source_status status
        text review_note
        uuid reviewed_by FK
    }
    COMMENT_THREADS {
        uuid id PK
        uuid section_id FK
        text quoted_text
        uuid created_by FK
        timestamptz resolved_at
        uuid resolved_by FK
    }
    COMMENTS {
        uuid id PK
        uuid thread_id FK
        uuid author_id FK
        text body
        timestamptz created_at
    }
    COMMENT_READS {
        uuid thread_id PK
        uuid user_id PK
        timestamptz read_at
    }
    AI_REQUESTS {
        uuid id PK
        uuid section_id FK
        suggestion_kind kind
        text original
        uuid requested_by FK
    }
    AI_SUGGESTIONS {
        uuid id PK
        uuid section_id FK
        text original
        text suggested
        text model
        text prompt_version
    }
    AI_SUGGESTION_DECISIONS {
        uuid suggestion_id PK
        suggestion_decision decision
        text note
        uuid decided_by FK
    }
    SECTION_VERSIONS {
        uuid id PK
        uuid section_id FK
        int number
        version_reason reason
        uuid restored_from FK
        jsonb content
        int step_version
        text steps_hash
        jsonb diff
        uuid author_id FK
    }
```

### Integrity rules

- Roles belong to a project, not an account: one person can be a professor on one project and a student on another.
- Clients never write to `project_members`, `invites` or `activity_log` directly. Writes go through `SECURITY DEFINER` functions (`create_project`, `create_invite`, `accept_invite`). Each checks the caller's role and writes to the activity log in the same transaction.
- Students can't change project settings. Nobody can delete a log entry through the API.
- A professor can delete a project, which hides it from everyone, and restore it. Only a project nobody else ever worked in can be removed for good, with its record and files. Closing an account does that to such projects. Students can leave and professors can remove them; what they wrote and the record of it stay.
- `activity_log` is append-only in three ways: there is no update or delete policy, table privileges are revoked, and a trigger raises on `UPDATE`, `DELETE` and `TRUNCATE`, even for the table owner. The one exception is removing a project for good, as above.
- Each log row stores `hash = sha256(prev_hash | canonical row)`, chained per project. `select * from verify_activity_chain('<project id>')` returns every broken link, so an empty result means the chain is intact. The viva package prints the latest hash to anchor it.
- Invites are single use, bound to the invited email, and expire after 7 days. Only the token's hash is stored.
- Clients only read `sections`, `section_steps` and `sources`. They write through `add_section`, `move_section`, `save_section_steps`, `set_section_status`, `add_source` and `review_source`, which check roles and write to the activity log like the functions above.
- `section_steps` is append-only, like `activity_log`. `sections.steps_hash` fingerprints every step so far and is copied into the activity log.
- The activity log gets one `section.edited` entry per person and section every 15 minutes. The steps themselves are all kept.
- `comments` is append-only. Threads can be resolved and reopened by any member, and both are logged. A professor's comment may add its own mark to the text and change nothing else; the database checks that the words are the same.
- `ai_requests`, `ai_suggestions` and `ai_suggestion_decisions` are append-only. A decision is final. Only the server's secret key can store a suggestion, and only a professor can decide one.
- `section_versions` is append-only. Each version records the edit it was taken at and the fingerprint of all edits up to there.
- When someone last read a thread (`comment_reads`) is visible only to them and is not logged.
- PDFs (up to 20 MB) are in a private Storage bucket. Only the project's members can open them, and nobody can replace or delete one through the API. The server deletes them when a project is removed for good.
- Live updates use a private Realtime topic per project, open to its members only. Browsers can announce who is viewing, but only the database can announce edits.

## Project layout

```
src/app/                Next.js routes (login, auth/confirm, projects, invite, help, about, privacy, terms, contact)
src/components/         shared UI, the figure kit and the editor
src/lib/                env, Supabase clients, validation, DB types
src/lib/ai/             the request to the AI model, and checks on its answer
src/lib/viva/           the viva package: its PDF, tables and ZIP
src/lib/sync/           live editing: schema, sync, reload recovery, realtime
supabase/migrations/    SQL schema, RLS, functions (one migration per feature)
supabase/seed.sql       dev seed
tests/unit/             Vitest
tests/e2e/              Playwright
```
