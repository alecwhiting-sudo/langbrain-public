@AGENTS.md

# Langbrain: notes for Claude Code

Alec directs this project and does not write code himself. Explain choices in plain language,
keep changes small, and run `npm test`, `npx eslint .` and `npm run build` before committing.

Spec: https://claude.ai/artifact/23uoXbDguxVtaddFbNfEkB (README.md lists what is built and what is not).
Read `docs/project-log.md` first: it holds the decisions, lessons and open items so far.
`docs/how-it-works.html` is Alec's plain-language guide to the architecture: keep it true when something it describes changes.
Alec's own material (word lists, exports, notes) goes in `context/`.

## How the code is laid out

- `lib/schema.ts`: the whole database schema, written so it can run repeatedly. Change tables here
  with `alter table ... add column if not exists` style statements so live data survives.
- `lib/db.ts`: the only place that talks to the database. Uses `DATABASE_URL` when set, otherwise a
  local PGlite file database. Loads the built-in word lists; raise `SEED_VERSION` there when adding a batch.
- `lib/store.ts`: every operation on the store. API routes and MCP tools must stay thin wrappers
  over these functions so the web app and AI assistants always behave the same.
- `lib/verbs.ts`: verb conjugation. Verbs are stored once in polite -masu form with a `verb_class`;
  plain form and all other forms are computed here, in the browser and on the server. Verbs for things that
  happen by themselves (`HAPPENS`) get no can / please / want to / let's forms. `scripts/verbs-check.ts` must pass.
- `lib/guide.ts`: the rules every AI assistant is given for how to teach Alec. Change his teaching
  experience here first; his own saved notes are added on top.
- `lib/mcp.ts` and `app/api/mcp/route.ts`: a small hand-written, stateless MCP server.
- `lib/auth.ts`: single-user access. Every route goes through `api()` in `lib/http.ts`; every page
  checks `browserIsAuthorised()`.
- `data/seed-words.ts`: the 209-word starter list, the only list a new install loads. `data/seed-words-2.ts`:
  510 more words, hand-written, no longer loaded (the conjugation check uses its verbs). Alec's database already
  holds both, plus his own Duolingo words (`context/duolingo-words-cleaned-2026-12.ts`, reference only).
  Learners add their own lists through `add_items` with `front_of_triage`, which puts them first in Triage.
- `scripts/`: smoke test, verb conjugation check (`verbs-check.ts`, hand-written answers), backup, restore,
  and `publish-public.sh` (see below).

## The public copy (MIT)

- This repository (`alecwhiting-sudo/Langbrain`) is private and is the source of truth: Vercel deploys from it,
  and the nightly backup writes Alec's whole database to its `backups` branch.
- A public copy, `alecwhiting-sudo/langbrain-public`, is released under the MIT licence (`LICENSE`, copyright
  alecwhiting-sudo). It started on 25 December 2026 as one clean commit with no history.
- Update it only when Alec asks, and only with `scripts/publish-public.sh` (run it without `--push` first to
  check). Never push this repository's history or the `backups` branch to it, and never make this repository public.
- Never put anything there from `context/` (Alec's own material) or any token, password, database address or
  personal email. Commits to it use the GitHub no-reply address. The script checks all of this and stops if not.
- Write code, comments and docs so they read well to strangers: the same files are published. Alec's personal
  data belongs in the database or in `context/`, never in shared code (for example as a built-in word list).

## Rules that must hold

- Every item has kana, romaji and English; kanji is optional. Nothing is saved without English.
- `review_events` is append-only. Undo marks a row `voided_at`; it never deletes. An item's state is
  always rebuilt by replaying its non-voided events (`rebuildState`), never patched by hand.
- An exposure never raises a status. Only a graded review does.
- Skills are tracked separately: listen, read_kana, read_kanji, speak, write.
- Kanji, furigana, romaji, polite or plain verb form and the verb-forms list are display settings,
  never changes to stored data. Verbs are always stored in polite -masu form.
- No endpoint answers without authorisation. With no token configured the app is open only in local development.

## Next steps, in order

1. Conversation breakdown: paste Japanese text first (`submit_text`), then audio upload and transcription.
2. Passkey login for the web app; OAuth for MCP clients; a settings page to revoke access.
3. Review sessions: listen and speak are built (`/review`, both directions); verb conjugation practice,
   reading, writing and sentence practice are not. Plan for verbs: one grammar item per form, tracked by form, not per verb.
4. A larger triage word list (about 1,500 words) with a licence that allows this use.
