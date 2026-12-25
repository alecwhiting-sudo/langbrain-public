# Project log

What has been decided and learned so far, so no chat history is needed to carry on.
Add to the bottom when something important changes.

## Where everything lives

- **Code**: this repository, `main` branch. Every change is pushed here.
- **Live site**: https://langbrain-two.vercel.app (Vercel project `langbrain`, team `divurj-projects`).
  Vercel rebuilds automatically on every push to `main`.
- **Data**: a Neon Postgres database created through Vercel's Storage tab and connected to the
  project. Alec's words and progress live only there (plus backups, once they are switched on).
- **Access**: one secret, `LANGBRAIN_TOKEN`, set in Vercel. Browsers sign in once at
  `/login?key=<token>`. Alec keeps the token; it is never written in the repository or in chats.
- **Claude connector**: a custom connector named Langbrain pointing at `/api/mcp`, sign-in method
  "API key", sent as `Authorization: Bearer`.
- **Spec**: https://claude.ai/artifact/23uoXbDguxVtaddFbNfEkB
- **Alec's own material** (word lists, exports, notes): the `context/` folder.

## Decisions

- The store is the product; apps and AI assistants are interchangeable front ends.
- Postgres, one API, MCP as a thin wrapper. FSRS for scheduling, with every review event kept.
- Every word holds kanji, kana, romaji and English. Verbs are stored once in polite form;
  plain form and conjugations are computed.
- Triage first (Know / Half-know / New) to capture what he already knows, then spaced review.
- Kanji is shown large above the kana in soft grey. Alec said this size is right.
- Drilling happens in the app's Review screen, where the format cannot drift. Chatbots are for
  conversation, guided by the rules in `lib/guide.ts`.
- Word lists are hand-written for this project so there is no licence question.

- Backups: the nightly job writes JSON and CSV to the `backups` branch. First successful run
  24 December 2026, after the `DATABASE_URL` secret was added to the repository.

## Lessons from real use

- Claude keeps an older copy of a connector's tool list for a while. A newly added tool may not be
  visible straight away, so tools must keep working with older argument shapes.
- A chatbot cannot send two messages in a row. Rules must be written as turn-by-turn patterns.
- Chatbots drift into long replies and talk about their own record keeping unless told very
  firmly not to. Even then it is not guaranteed.
- On iPhone the plain undo arrow turns into an emoji unless followed by a text-style marker.
- The first 209 starter words were mostly already known to him. Pitch new batches higher.

## Open items

- Three stray results were recorded on もう by a chatbot on 22 December. Clear with the
  `undo_results` tool (word もう, count 3).
- Passkey login and OAuth, to replace the single token.
- Conversation breakdown (paste text, then audio).

## 24 December 2026: English → Japanese review

- The Review screen has a direction switch, saved as `review_direction` in settings.
  English → Japanese is recorded as the `speak` skill, so it never changes his listening record.
- Only words he already knows or half-knows by ear come up for saying, five new ones at a time
  when nothing is due. They stay hidden until he tries, with a Hint (first kana) for when he is stuck.
- A schema change needs the dev server restarted locally: the schema is applied once when the app starts.

## 24 December 2026: verb conjugation check

- `npm test` now also runs `scripts/verbs-check.ts`: every form of one verb per pattern written out by hand,
  the verbs that look like the other type, and a sweep of all 161 verbs in the word lists.
- Fixed: verbs for things that happen by themselves (晴れる, 壊れる, 届く, 開く read あく, ...) no longer get
  "can", "please", "want to" or "let's". Some of those were really a different verb (開く "can" gave あける).
  くれる no longer gets a "can" form.
- Before conjugations become test answers, any new verb pattern should get a hand-written line in that check.

## 24 December 2026: steering Review

- Two choices on the Review screen, both saved in settings: direction (`review_direction`:
  Japanese → English, English → Japanese, or `mix`) and focus (`review_focus`: all, verbs, other).
- Both ways: due words from either direction come first, oldest first; new ones alternate between the
  two directions. A word appears at most once per batch so one direction cannot give the other away.
  Each answer is saved against the direction that card was in.
- A verb is anything with part of speech "verb" or a verb class.
- The database check on `review_direction` was dropped when `mix` was added; the app checks the value.

## 25 December 2026: fixes from real use, and a guide

- "Hear it" often stayed silent on iPhone. Speech now lives in one place, `lib/speech.ts`. It only cancels
  when something is playing (cancel then speak at once can drop the word in Safari), resumes speech left paused
  in the background, keeps hold of the utterance, prefers Kyoko / O-ren / Otoya, and tries once more if
  nothing starts within a second. Not yet confirmed on his phone.
- He couldn't find English → Japanese: the tap-to-cycle pills hid the other choices. Direction and focus are
  now always-visible choices at the top of Review.
- Home link enlarged to a proper thumb target. A loading screen (`app/loading.tsx`) shows the moment a link
  is tapped, and the home page uses `homeSummary()` (two parallel queries instead of seven in a row).
- `docs/how-it-works.html`: a plain-language guide to the architecture.

## 25 December 2026 (later): still no sound on his iPhone

- "Hear it" was still silent after the first fix. The automatic retry was removed (on iPhone it could cancel a
  word that was only slow to start). Instead the app now notices when the voice never starts, errors, or reports
  "finished" without starting, and then says "No sound came out" and shows the word. If he hears nothing and
  that note does NOT appear, the voice did play: the sound is off on the phone (volume or silent switch).
  If the note does appear, the phone's own speech is failing, and recorded audio from a text-to-speech
  service would be the next step (a small running cost; his decision).
- Listen first hid the word behind "？" with no explanation, so with no sound he saw only the question mark.
  The card now says what Listen first does, has a "Show the word" button, and shows the word when sound fails.
- The end of a batch briefly showed おわり (finished) and then more words. It now shows "…" while loading.
- Home shows its buttons at once and fills in the numbers when the database answers (streamed with Suspense).
  The live app runs in Vercel's Washington region (iad1); slowness is mostly waking up after idle time.
- Words marked New used to open by themselves (meaning shown, no question). In Both ways that looked like the
  answer appearing before he asked. Every card now waits for Show answer.

## 25 December 2026: lessons, Progress, and the iPhone silent switch

- Review is now in lessons: a setup screen (direction, words, 10/20/30), a fixed list (due first, then at most
  half new), a Finish button, and one summary that waits for every save and says "✓ N answers saved", or
  offers Try again. Answers are still saved one by one as they are given, so closing the app loses nothing.
  Lesson length is remembered per device (localStorage).
- Progress page (`/progress`, `progressAt()` in the store): now / today / 7 days / 30 days / all time and
  8 weekly points, all by replaying the answer log. Learning counts only from practice: a word sorted as
  Know in Triage is "new to your record", not "became known".
- Audio research (built-in browser speech only): on iPhone the silent switch appears to mute speech
  while it still reports speaking; a December 2026 real-device test on iOS 27.2 found this, and that
  `navigator.audioSession.type = "playback"` did not fix it there; another project reports it did. We now set
  it and play a 0.05 s silent clip inside each tap (can pause other apps' music), and show an iPhone-only
  reminder to turn the silent switch off. If that is not enough, recorded audio is the only reliable route.
- Confirmed by Alec on his iPhone, 25 December 2026: "Hear it" was silent because the phone was in silent mode.
  With silent mode off, the built-in voice works. Still to find out: whether the audioSession workaround
  (commit 97562a2) lets it play with silent mode on.
- The first syllable was often clipped on his iPhone (the audio output waking up as the word starts).
  `keepAudioAwake()` in `lib/speech.ts` now plays a looping 1 s silent clip during a lesson (from Start lesson)
  and in Triage (from the first Hear it), iPhone/iPad only, and stops when the lesson ends or the screen is
  left. iOS may show Langbrain in Now Playing meanwhile. Not yet confirmed on his phone.
- Progress looked as if it showed only recent activity on one phone. It always read the whole database, but
  its rows counted practice only, so the 285 words known from Triage never appeared, and the record only
  starts on 22 December 2026, so 7 days, 30 days and all time match for now. The table now has three groups:
  "Your record" (net change in known / half-known, Triage included), "Through practice", and "Activity"
  (Triage verdicts, answers in the app, answers with Claude). Checked against the 25 December backup.

## 25 December 2026: public copy under MIT; bring your own words

- Scanned all 30 commits on both branches: no secrets. Personal data that would have been exposed: the
  `backups` branch (the whole database), Alec's email on commits, and the Duolingo exports.
- So this repository stays private, and `alecwhiting-sudo/langbrain-public` is a public copy under MIT
  (copyright alecwhiting-sudo): one clean commit, no history, no backups, no `context/` files, no-reply author.
  `scripts/publish-public.sh` is the only way to update it (CLAUDE.md has the rules). New README with the hook:
  "share your language brain with an AI, so it talks to you at your level".
- New installs load only the 209-word starter list. Alec's Duolingo words moved out of shared code to
  `context/duolingo-words-cleaned-2026-12.ts` (his database already has them; nothing is lost). The second batch
  stays in `data/` for the verb check but is no longer loaded.
- `add_items` has `front_of_triage`: a learner's own list (Duolingo export, textbook) goes first in Triage, and
  untriaged words already in the store move up. The tool tells the assistant to clean the list first.
  Duolingo has no export button; its word list is at duolingo.com/practice-hub/words and extensions such as
  Hemiglot or Lingo Champion download it. The README and the Triage screen explain this.
- Open item: how closely an AI follows the teaching rules (`lib/guide.ts`) varies by model and version: sentences
  too long, unknown words, unasked explanations, mentions of logging. The rules are instructions, not controls.
  Ideas: compare the same session across models; a tool that checks a sentence against the learner's vocabulary
  before it is sent; shorter, sharper rules. The guide's section 7 explains the briefing and this limit.
