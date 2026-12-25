# Langbrain

**Share your language brain with an AI, so it talks to you at exactly your level.**

Langbrain is an open record of every Japanese word you know, half-know and are learning, and an
[MCP](https://modelcontextprotocol.io) server that lets Claude (or any AI assistant) read it, converse with
you inside it, and quietly update it as you go.

---

## The problem

**Language apps are closed.** Years of streaks, lessons and reviews sit inside someone else's app. You can't
see what it thinks you know, take it elsewhere, or change how it teaches you.

**AI chatbots don't know your level.** Ask one to "chat with me in Japanese" and within three messages it is
using words you've never met, in sentences too long to follow. It has no idea what you know, so it guesses,
and it forgets everything when the chat ends.

## What if…

…your AI tutor could open a record of every word you know before saying anything?

It would build sentences only from words you know, with at most one new word at a time. It would notice
which words you got right and which you missed, and save that without breaking the conversation. Next
time, in any chat and with any assistant that speaks MCP, it would pick up exactly where you left off.

That record is Langbrain.

```mermaid
flowchart LR
  you((You)) -- triage, review --> app[Langbrain web app]
  app <--> db[(Your language brain<br/>words · skills · every answer)]
  ai[Claude or any MCP assistant] <-- MCP: read your level, log results --> db
  you -- conversation at your level --> ai
```

## What a session looks like

You tell Claude "let's practise Japanese". Before writing a word it calls `get_frontier` and
`get_vocabulary`, and gets your known and half-known words plus a set of teaching rules. Then:

> **Claude:** きのう なにを たべましたか。
> **You:** What did you eat yesterday?
> **Claude:** Right: "What did you eat yesterday?"
> **You:** next
> **Claude:** ともだちと えいがを みたいです。

One short sentence at a time, built from your words, with English only after you answer (so it works with
read-aloud for listening practice). Every result is logged in the background with `log_results`, so the
words you got right move towards *known*, and the ones you missed come back sooner in your next review.

## What's inside

- **Triage** (`/triage`): sort words quickly into Know / Half-know / New, with audio. It starts with a
  209-word starter list so the app works straight away; then you add your own words (see below).
- **Review** (`/review`): spaced-repetition lessons (FSRS) of 10, 20 or 30 words, Japanese → English
  (listening) or English → Japanese (speaking), or both. Focus on verbs or everything else. Every answer is
  saved instantly, and the summary confirms it.
- **Progress** (`/progress`): where you stand, what moved today, this week, this month and all time, and a
  weekly chart of known words.
- **An honest record.** Skills are tracked separately (hearing a word ≠ saying it). The answer log is
  append-only: undo marks an answer void and never deletes it, and every word's state is rebuilt by
  replaying its answers.
- **Verbs done once.** Stored in polite form with a verb class; plain, て, past, negative, want-to and other
  forms are computed, checked against a hand-written answer key.
- **MCP server** (`/api/mcp`), the bridge to your AI:

  | Tool | What the assistant uses it for |
  |---|---|
  | `get_frontier` | Your level, teaching rules and settings, called at the start of every session |
  | `get_vocabulary` | Every word you know or half-know, to build sentences from |
  | `log_results`, `log_review`, `log_exposure`, `undo_results` | Recording how you did, silently |
  | `add_items`, `search_items` | Adding words you met in conversation; looking words up |
  | `get_due_items` | Words due for review, to weave into the chat |
  | `set_teaching_notes`, `get_settings`, `update_settings` | Your own standing instructions ("shorter sentences", "more food words") and display settings |

  The teaching rules live in [`lib/guide.ts`](lib/guide.ts). Edit them to change how every assistant
  teaches you.

## Bring your own words

The starter list is only there so the app works on day one. Langbrain gets useful when it holds the words
*you* have met. Words you add go to the front of Triage, so you sort them first.

**From Duolingo.** Duolingo has no export button, but its word list is at
[duolingo.com/practice-hub/words](https://www.duolingo.com/practice-hub/words) (on the website; it may need a
Super subscription, and some courses don't show one). Free browser extensions can download it as text or CSV,
for example [Hemiglot](https://hemiglot.com/extension/tutorial/) or
[Lingo Champion](https://lingochampion.com/en-US/download-duolingo-vocabulary/). Check an extension's reviews
before installing it, as Duolingo changes its site often.

**From anywhere else.** A textbook's word list, an Anki or Quizlet export, a page of notes or a photo of one:
any list works.

**Then hand it to your AI.** With Langbrain connected, paste the list into Claude and say:

> Add these to my Langbrain, at the front of Triage.

It cleans the list up (drops sentence fragments, adds kana readings for kanji, puts verbs in the form
Langbrain stores) and adds the words with `add_items`. Words already in your record are skipped, and
starter words you haven't sorted yet move to the front.

## Use it for any language

Langbrain started with Japanese because that's the language its author is learning: it was built to solve
one learner's own problem. Fork it and make it yours, for whatever language you're learning. The idea isn't
specific to Japanese: a record
of your words, each skill tracked separately, an answer log, a scheduler, and an AI that reads your level before
it speaks.

Today the code is built around Japanese, so another language needs some changes. A coding agent such as
Claude Code can make them if you point it at this list:

- **Word fields:** every word needs kana, romaji and English (`lib/store.ts`, `lib/romaji.ts`, `lib/schema.ts`).
  Swap these for what your language needs, for example the word, its pronunciation and English.
- **Skills:** `read_kana` and `read_kanji` are Japanese. Keep listen, speak and write, and replace the rest.
- **Verbs:** conjugation (`lib/verbs.ts`) is Japanese-only. Replace it, or switch the verb-forms list off.
- **Voice:** "Hear it" asks the device for a Japanese voice (`lib/speech.ts`). Change the language code.
- **Teaching rules:** `lib/guide.ts` tells the AI how to teach (in Japanese, with kana). Rewrite them for your
  language and level.
- **Starter list:** replace `data/seed-words.ts` with a couple of hundred common words in your language.

## Set up your own

You need a free Postgres database and somewhere to host a Next.js app. Neon and Vercel both have free tiers.

1. **Fork this repository.** Make your fork private if you plan to switch on backups (step 6).
2. **Database:** create a Postgres database (on Neon, for example) and copy its connection string.
3. **Host:** import the repository into Vercel and add two environment variables:
   `DATABASE_URL` (the connection string) and `LANGBRAIN_TOKEN` (a long random secret, for example
   `openssl rand -hex 32`). The database tables and the word lists set themselves up on first start.
4. **Each device, once:** open `https://<your-site>/login?key=<LANGBRAIN_TOKEN>`. It stays signed in for 90 days.
   On iPhone, use Share → Add to Home Screen so it opens like an app.
5. **Connect your AI:** in Claude, add a custom connector with the address
   `https://<your-site>/api/mcp?key=<LANGBRAIN_TOKEN>`. Any MCP client that supports remote servers works.
6. **Backups (optional):** add `DATABASE_URL` as a repository secret and run *Actions → Nightly backup*. It
   exports the whole database as JSON and CSV to a `backups` branch. To run it every night, add the schedule
   back in `.github/workflows/backup.yml`, in a **private** repository only.

Anyone holding the token has full access, so treat both links like a password.

## Working on it locally

```
npm install
npm run dev      # http://localhost:3000, with a built-in file database and no setup
npm test         # end-to-end check of the store, the MCP tools and verb conjugation
npm run backup -- some-folder
npm run restore -- some-folder --yes
```

The architecture is explained in plain language in [`docs/how-it-works.html`](docs/how-it-works.html)
(download it and open it in a browser). Decisions and lessons learned are in
[`docs/project-log.md`](docs/project-log.md).

## Not built yet

- Breaking down a conversation you had (paste the text or upload audio, then log every word in it)
- Passkey login, and OAuth for MCP clients (a single secret token stands in for now)
- Verb conjugation drills, reading and writing practice, sentence practice
- Recorded audio (today "Hear it" uses the device's built-in voice; on iPhone, silent mode mutes it)

## How it was made

Langbrain was designed and directed by a language learner who doesn't write code, and built in
conversation with Claude Code. The rules it was built to keep are in [`CLAUDE.md`](CLAUDE.md).

## Keeping a public copy

If you develop in a private repository (with backups switched on) and publish a public copy, as this project
does, `scripts/publish-public.sh` makes the copy: it leaves out personal files in `context/` and the git history,
makes the backup workflow manual-only, checks for secrets, and pushes one commit.

## Licence

MIT: see [LICENSE](LICENSE). The built-in word lists in `data/` were written for this project and are
covered by the same licence.
