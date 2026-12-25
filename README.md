# Langbrain

A personal record of the Japanese I know, half-know and am learning. One database, one API,
and an MCP server so any AI assistant can read where I am and log what I learn.

Full spec: https://claude.ai/artifact/23uoXbDguxVtaddFbNfEkB

How it all fits together, in plain language: open `docs/how-it-works.html` in a browser.

## What works today

- **The store**: Postgres tables for items (kanji, kana, romaji, English), per-skill status, an
  append-only review log, sources, occurrences and settings. The schema applies itself on first start.
- **Triage** at `/triage`: one word per screen, hear it, tap for English, then Know / Half-know / New.
  Starts with 209 common words.
- **Review** at `/review`: lessons of 10, 20 or 30 words, then Forgot / Hard / Got it, with Finish and a
  summary that confirms everything was saved. Two directions: Japanese → English (hear it, tracked as the
  listen skill), English → Japanese (say it, tracked as speak), or both mixed. A focus choice narrows it to
  verbs only or everything except verbs.
- **Progress** at `/progress`: totals now, what moved today / 7 days / 30 days / all time, known words by week.
- **API** under `/api`: `frontier`, `items`, `reviews`, `due`, `settings`, `triage`.
- **MCP server** at `/api/mcp` with eight tools: `get_frontier`, `search_items`, `add_items`,
  `log_review`, `log_exposure`, `get_due_items`, `get_settings`, `update_settings`.
- **Nightly backup** to the `backups` branch as JSON and CSV, plus a tested restore script.

## Not built yet

- Conversation breakdown (recording, transcription, logging vocabulary)
- Passkey login and OAuth (a single secret token stands in for now)
- Sentence practice, verb conjugation practice, review for reading and writing, video

## Putting it online

1. **Database**: create a free Postgres database (Neon suggested) and copy its connection string.
2. **Vercel**: import this repository and add two environment variables:
   `DATABASE_URL` (the connection string) and `LANGBRAIN_TOKEN` (a long random secret).
3. **Each device, once**: open `https://<your-site>/login?key=<LANGBRAIN_TOKEN>`. It stays signed in for 90 days.
4. **Claude or another assistant**: add a custom connector with the address
   `https://<your-site>/api/mcp?key=<LANGBRAIN_TOKEN>`.
5. **Backups**: add `DATABASE_URL` as a repository secret on GitHub. The backup then runs every night.

Anyone holding the token has full access, so treat both links like a password.

## Working on it locally

```
npm install
npm run dev      # http://localhost:3000, uses a file database in .data/ with no setup
npm test         # end-to-end check of the store and MCP tools
npm run backup -- some-folder
npm run restore -- some-folder --yes
```

## Licence

MIT: see [LICENSE](LICENSE). The built-in word lists in `data/` were written for this project and are
covered by the same licence.

Keep your own copy private if you switch on backups: they commit the whole database to a branch of the repository.
