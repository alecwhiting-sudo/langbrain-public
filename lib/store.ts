// Everything the app and any AI can do with the store lives here.
// API routes and MCP tools are thin wrappers over these functions.
import { createEmptyCard, fsrs, Rating, State, type Card, type Grade } from "ts-fsrs";
import { query } from "./db";
import { toRomaji, isKanaOnly, romajiToHiragana } from "./romaji";
import { inferVerbClass, plainForm, VERB_CLASSES, type VerbClass } from "./verbs";
import { fullGuide } from "./guide";

export const SKILLS = ["listen", "read_kana", "read_kanji", "speak", "write"] as const;
export type Skill = (typeof SKILLS)[number];
export const RATINGS = ["again", "hard", "good", "easy"] as const;
export type RatingName = (typeof RATINGS)[number];

export type Item = {
  id: string;
  type: string;
  kanji: string | null;
  kana: string;
  romaji: string;
  english: string;
  part_of_speech: string | null;
  verb_class: string | null;
};

const ITEM_COLS = "i.id, i.type, i.kanji, i.kana, i.romaji, i.english, i.part_of_speech, i.verb_class";
const scheduler = fsrs();
const GRADE: Record<RatingName, Grade> = {
  again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy,
};

export class InputError extends Error {}

function assertSkill(skill: string): asserts skill is Skill {
  if (!SKILLS.includes(skill as Skill)) throw new InputError(`skill must be one of: ${SKILLS.join(", ")}`);
}

// ---------- items ----------

export type NewItem = {
  kana: string; english: string; kanji?: string | null; type?: string;
  part_of_speech?: string | null; notes?: string | null; verb_class?: string | null;
};

// With `front`, the words go to the front of the Triage queue: for a list the learner has already met,
// such as their Duolingo words. A word already in the store that is not yet triaged moves to the front too.
export async function addItems(list: NewItem[], source: string, front = false) {
  const added: Item[] = [], skipped: { kana: string; reason: string }[] = [], moved: string[] = [];
  for (const raw of list) {
    const kana = (raw.kana ?? "").trim(), english = (raw.english ?? "").trim();
    const kanji = (raw.kanji ?? "").trim() || null;
    if (!kana || !english) { skipped.push({ kana, reason: "kana and english are both required" }); continue; }
    if (!isKanaOnly(kana)) { skipped.push({ kana, reason: "kana must be hiragana or katakana only" }); continue; }
    let verbClass: string | null = null;
    if (raw.verb_class) {
      if (!VERB_CLASSES.includes(raw.verb_class as VerbClass)) {
        skipped.push({ kana, reason: `verb_class must be one of: ${VERB_CLASSES.join(", ")}` }); continue;
      }
      if (!kana.endsWith("ます")) { skipped.push({ kana, reason: "verbs are stored in polite -masu form" }); continue; }
      verbClass = raw.verb_class;
    } else if (raw.part_of_speech === "verb") {
      verbClass = inferVerbClass(kana, kanji);
    }
    const rows = await query<Item>(
      `insert into items as i (type, kanji, kana, romaji, english, part_of_speech, notes, first_source, verb_class, frequency_rank)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict do nothing returning ${ITEM_COLS}`,
      [raw.type ?? "word", kanji === kana ? null : kanji, kana, toRomaji(kana), english,
       raw.part_of_speech ?? null, raw.notes ?? null, source, verbClass, front ? 0 : null],
    );
    if (rows[0]) { added.push(rows[0]); continue; }
    if (front) {
      const bumped = await query(
        `update items i set frequency_rank = 0
         where i.kana = $1 and coalesce(i.kanji, '') = coalesce($2, '')
           and not exists (select 1 from skill_states s where s.item_id = i.id and s.skill = 'listen')
         returning i.id`, [kana, kanji === kana ? null : kanji]);
      if (bumped.length) { moved.push(kana); continue; }
    }
    skipped.push({ kana, reason: "already in the store" });
  }
  return front ? { added, moved_to_front: moved, skipped } : { added, skipped };
}

export async function searchItems(q: string, limit = 20) {
  const text = q.trim();
  if (!text) return [];
  const like = `%${text.toLowerCase()}%`;
  return query<Item & { statuses: Record<string, string> | null }>(
    `select ${ITEM_COLS},
       (select jsonb_object_agg(s.skill, s.status) from skill_states s where s.item_id = i.id) as statuses
     from items i
     where i.kana like $1 or i.kanji like $1 or lower(i.romaji) like $1 or lower(i.english) like $1 or i.kana like $2
     order by (i.kana = $3 or i.kanji = $3 or lower(i.romaji) = $3) desc, i.frequency_rank nulls last
     limit $4`,
    [like, `%${romajiToHiragana(text.toLowerCase())}%`, text.toLowerCase(), Math.min(limit, 100)],
  );
}

// ---------- reviews ----------

function statusAfter(card: Card, rating: RatingName) {
  if (rating === "again") return "half_known";
  return card.state === State.Review && rating !== "hard" ? "known" : "half_known";
}

// Works out an item's state for one skill by replaying every review that still counts.
// This is what makes undo safe: void an event, replay, and the state is as if it never happened.
type GradedEvent = { rating: RatingName; client: string; created_at: string | Date };

// Replays graded answers, oldest first, to give the schedule and status they add up to.
// Shared by rebuildState (the state now) and progressAt (the state at any moment in the past).
function replay(events: GradedEvent[]) {
  let card: Card | null = null;
  let status = "new";
  let last = new Date();
  for (const e of events) {
    const at = new Date(e.created_at);
    last = at;
    // In triage, "New" means not learned yet: no schedule until he first studies it.
    if (e.client === "triage" && e.rating === "again") { card = null; status = "new"; continue; }
    card = scheduler.next(card ?? createEmptyCard(at), at, GRADE[e.rating]).card;
    // A triage verdict is his own judgement, so it sets the status directly.
    status = e.client === "triage" ? (e.rating === "easy" ? "known" : "half_known") : statusAfter(card, e.rating);
  }
  return { card, status, last };
}

async function rebuildState(itemId: string, skill: string) {
  const events = await query<GradedEvent>(
    `select rating, client, created_at from review_events
     where item_id = $1 and skill = $2 and kind = 'graded' and voided_at is null and rating is not null
     order by id`, [itemId, skill]);
  if (!events.length) {
    await query("delete from skill_states where item_id = $1 and skill = $2", [itemId, skill]);
    return { status: null, due_at: null };
  }
  const { card, status, last } = replay(events);
  await query(
    `insert into skill_states (item_id, skill, status, stability, difficulty, due_at, last_reviewed_at, fsrs)
     values ($1,$2,$3,$4,$5,$6,$7,$8)
     on conflict (item_id, skill) do update set status = excluded.status, stability = excluded.stability,
       difficulty = excluded.difficulty, due_at = excluded.due_at,
       last_reviewed_at = excluded.last_reviewed_at, fsrs = excluded.fsrs`,
    [itemId, skill, status, card?.stability ?? null, card?.difficulty ?? null, card?.due ?? null, last,
     card ? JSON.stringify(card) : null],
  );
  return { status, due_at: card?.due ?? null };
}

export async function logReview(p: {
  itemId: string; skill: string; rating: string; client: string; sourceId?: string | null;
}) {
  assertSkill(p.skill);
  if (!RATINGS.includes(p.rating as RatingName)) throw new InputError(`rating must be one of: ${RATINGS.join(", ")}`);
  const exists = await query("select 1 from items where id = $1", [p.itemId]);
  if (!exists.length) throw new InputError("no item with that id");
  await query(
    `insert into review_events (item_id, skill, rating, kind, client, source_id) values ($1,$2,$3,'graded',$4,$5)`,
    [p.itemId, p.skill, p.rating, p.client, p.sourceId ?? null],
  );
  return rebuildState(p.itemId, p.skill);
}

// Finds items from text: kana or kanji, polite or plain form.
async function wordLookup(): Promise<Map<string, string>> {
  const items = await query<Item>(`select ${ITEM_COLS} from items i order by i.frequency_rank nulls last`);
  const lookup = new Map<string, string>();
  const remember = (text: string | null | undefined, id: string) => { if (text && !lookup.has(text)) lookup.set(text, id); };
  for (const it of items) { remember(it.kana, it.id); remember(it.kanji, it.id); }
  for (const it of items) {
    const plain = plainForm(it);
    if (plain) { remember(plain.kana, it.id); remember(plain.kanji, it.id); }
  }
  return lookup;
}

// Accepts an id or the word itself, so an assistant never has to copy ids around.
export async function resolveItemId(idOrWord: string): Promise<string> {
  const text = idOrWord.trim();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(text)) return text;
  const id = (await wordLookup()).get(text);
  if (!id) throw new InputError(`no word "${text}" in the store`);
  return id;
}

// Records several results at once, with words given as text.
export async function logResults(results: { word?: string; rating?: string; skill?: string }[], client: string) {
  const lookup = await wordLookup();
  let logged = 0;
  const not_recorded: string[] = [];
  for (const r of results) {
    const word = String(r.word ?? "").trim();
    const itemId = lookup.get(word);
    try {
      if (!itemId) throw new InputError("unknown word");
      await logReview({ itemId, skill: r.skill ?? "listen", rating: String(r.rating ?? ""), client });
      logged++;
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      not_recorded.push(word);
    }
  }
  return { logged, not_recorded };
}

// Takes back the most recent result(s) recorded for a word. The events are kept but marked void,
// and the word's state is rebuilt as if they had never been recorded.
export async function undoResults(p: { word: string; count?: number; skill?: string }) {
  const itemId = await resolveItemId(p.word);
  if (p.skill) assertSkill(p.skill);
  const count = Math.min(Math.max(Math.floor(p.count ?? 1), 1), 10);
  const events = await query<{ id: number; skill: string }>(
    `select id, skill from review_events
     where item_id = $1 and kind = 'graded' and voided_at is null and ($2::text is null or skill = $2)
     order by id desc limit $3`, [itemId, p.skill ?? null, count]);
  for (const e of events) await query("update review_events set voided_at = now() where id = $1", [e.id]);
  for (const skill of new Set(events.map((e) => e.skill))) await rebuildState(itemId, skill);
  return { undone: events.length };
}

// A word merely heard or read. Recorded, but never raises a status on its own.
export async function logExposure(p: { itemId: string; skill: string; client: string; sourceId?: string | null }) {
  assertSkill(p.skill);
  const exists = await query("select 1 from items where id = $1", [p.itemId]);
  if (!exists.length) throw new InputError("no item with that id");
  await query(
    `insert into review_events (item_id, skill, kind, client, source_id) values ($1,$2,'exposure',$3,$4)`,
    [p.itemId, p.skill, p.client, p.sourceId ?? null],
  );
  return { ok: true };
}

export async function dueItems(skill: string, limit = 20) {
  assertSkill(skill);
  return query<Item & { status: string; due_at: string }>(
    `select ${ITEM_COLS}, s.status, s.due_at from skill_states s join items i on i.id = s.item_id
     where s.skill = $1 and s.due_at is not null and s.due_at <= now()
     order by s.due_at limit $2`,
    [skill, Math.min(limit, 100)],
  );
}

// ---------- settings ----------

export type Settings = {
  show_kanji: boolean; show_furigana: boolean; show_romaji: boolean; active_skills: string[];
  verb_form: "polite" | "plain"; show_conjugations: boolean;
  review_direction: ReviewDirection; review_focus: ReviewFocus;
};

// Japanese to English tests hearing a word (listen); English to Japanese tests producing it (speak).
// Both ways mixes the two, each word still tracked separately per direction.
export type ReviewDirection = "ja_en" | "en_ja" | "mix";
export const DIRECTION_SKILLS: Record<ReviewDirection, ("listen" | "speak")[]> = {
  ja_en: ["listen"], en_ja: ["speak"], mix: ["listen", "speak"],
};
// Which words Review offers. The SQL is fixed text, never built from input.
export type ReviewFocus = "all" | "verbs" | "other";
const IS_VERB = "(coalesce(i.part_of_speech, '') = 'verb' or i.verb_class is not null)";
const FOCUS_SQL: Record<ReviewFocus, string> = { all: "true", verbs: IS_VERB, other: `not ${IS_VERB}` };

export async function getSettings(): Promise<Settings> {
  return (await query<Settings>(
    "select show_kanji, show_furigana, show_romaji, active_skills, verb_form, show_conjugations, review_direction, review_focus from settings where id = 1"))[0];
}

export async function updateSettings(patch: Partial<Settings>) {
  if (patch.verb_form !== undefined) {
    if (patch.verb_form !== "polite" && patch.verb_form !== "plain") throw new InputError("verb_form must be polite or plain");
    await query("update settings set verb_form = $1 where id = 1", [patch.verb_form]);
  }
  if (patch.review_direction !== undefined) {
    if (!(patch.review_direction in DIRECTION_SKILLS)) throw new InputError("review_direction must be ja_en, en_ja or mix");
    await query("update settings set review_direction = $1 where id = 1", [patch.review_direction]);
  }
  if (patch.review_focus !== undefined) {
    if (!(patch.review_focus in FOCUS_SQL)) throw new InputError("review_focus must be all, verbs or other");
    await query("update settings set review_focus = $1 where id = 1", [patch.review_focus]);
  }
  for (const key of ["show_kanji", "show_furigana", "show_romaji", "show_conjugations"] as const) {
    if (typeof patch[key] === "boolean") await query(`update settings set ${key} = $1 where id = 1`, [patch[key]]);
  }
  if (Array.isArray(patch.active_skills)) {
    patch.active_skills.forEach(assertSkill);
    await query("update settings set active_skills = $1 where id = 1", [patch.active_skills]);
  }
  return getSettings();
}

// ---------- teaching notes and vocabulary for AI assistants ----------

export async function getTeachingNotes(): Promise<string | null> {
  return (await query<{ teaching_notes: string | null }>("select teaching_notes from settings where id = 1"))[0].teaching_notes;
}

export async function setTeachingNotes(notes: string) {
  const text = notes.trim().slice(0, 4000);
  await query("update settings set teaching_notes = $1 where id = 1", [text || null]);
  return { teaching_notes: text || null };
}

// Every word he knows or half-knows, compact enough for an assistant to hold in mind.
// A word counts once, by its best status across skills. Verbs come in the form he is practising.
export async function getVocabulary() {
  const rows = await query<Item & { known: boolean }>(
    `select ${ITEM_COLS}, bool_or(s.status = 'known') as known
     from items i join skill_states s on s.item_id = i.id
     where s.status in ('known', 'half_known')
     group by i.id order by i.frequency_rank nulls last`);
  const { verb_form } = await getSettings();
  const line = (r: Item) => {
    const shown = (verb_form === "plain" && plainForm(r)) || r;
    return [shown.kana, shown.kanji ?? "", r.english].join("|");
  };
  return {
    format: `kana|kanji|english. Verbs are shown in ${verb_form} form, the form he is practising: use them as written.`,
    known: rows.filter((r) => r.known).map(line),
    half_known: rows.filter((r) => !r.known).map(line),
  };
}

// ---------- frontier ----------

export async function getFrontier() {
  const counts = await query<{ skill: string; status: string; n: number }>(
    "select skill, status, count(*)::int as n from skill_states group by skill, status order by skill, status");
  const [{ total, untriaged }] = await query<{ total: number; untriaged: number }>(
    `select count(*)::int as total,
       count(*) filter (where not exists (select 1 from skill_states s where s.item_id = i.id))::int as untriaged
     from items i`);
  const halfKnown = await query<Item & { skill: string }>(
    `select ${ITEM_COLS}, s.skill from skill_states s join items i on i.id = s.item_id
     where s.status = 'half_known' order by random() limit 25`);
  const suggestedNew = await query<Item>(
    `select ${ITEM_COLS} from items i
     where exists (select 1 from skill_states s where s.item_id = i.id and s.status = 'new')
     order by i.frequency_rank nulls last limit 10`);
  const [{ due }] = await query<{ due: number }>(
    "select count(*)::int as due from skill_states where due_at is not null and due_at <= now()");
  const by_skill: Record<string, Record<string, number>> = {};
  for (const c of counts) (by_skill[c.skill] ??= {})[c.status] = c.n;
  return {
    how_to_teach: fullGuide(await getTeachingNotes()),
    total_items: total, not_yet_triaged: untriaged, due_for_review: due, by_skill,
    half_known_sample: halfKnown, suggested_new: suggestedNew, settings: await getSettings(),
  };
}

// Just the numbers the home screen shows, asked for together so it opens quickly.
export async function homeSummary() {
  const [counts, [totals]] = await Promise.all([
    query<{ skill: string; status: string; n: number }>(
      "select skill, status, count(*)::int as n from skill_states group by skill, status"),
    query<{ total: number; untriaged: number; due: number }>(
      `select count(*)::int as total,
         count(*) filter (where not exists (select 1 from skill_states s where s.item_id = i.id))::int as untriaged,
         (select count(*)::int from skill_states where due_at is not null and due_at <= now()) as due
       from items i`),
  ]);
  const by_skill: Record<string, Record<string, number>> = {};
  for (const c of counts) (by_skill[c.skill] ??= {})[c.status] = c.n;
  return { total_items: totals.total, not_yet_triaged: totals.untriaged, due_for_review: totals.due, by_skill };
}

// ---------- triage ----------

const TRIAGE = { know: "known", half: "half_known", new: "new" } as const;
export type TriageAnswer = keyof typeof TRIAGE;

export async function triageNext(limit = 20) {
  const items = await query<Item>(
    `select ${ITEM_COLS} from items i
     where not exists (select 1 from skill_states s where s.item_id = i.id and s.skill = 'listen')
     order by i.frequency_rank nulls last, i.created_at, i.id limit $1`, [limit]);
  const [progress] = await query<{ done: number; total: number }>(
    `select count(*) filter (where exists
       (select 1 from skill_states s where s.item_id = i.id and s.skill = 'listen'))::int as done,
       count(*)::int as total from items i`);
  return { items, progress, settings: await getSettings() };
}

export async function triageAnswer(itemId: string, answer: string) {
  if (!(answer in TRIAGE)) throw new InputError("answer must be know, half or new");
  const rating = { know: "easy", half: "hard", new: "again" }[answer as TriageAnswer];
  await logReview({ itemId, skill: "listen", rating, client: "triage" });
  return { ok: true };
}

// Reverses the most recent answer given on a screen ("triage" or "review").
export async function undoLast(client: "triage" | "review") {
  const last = await query<{ id: number; item_id: string; skill: string }>(
    `select id, item_id, skill from review_events where client = $1 and voided_at is null order by id desc limit 1`, [client]);
  if (!last.length) return { undone: null };
  await query("update review_events set voided_at = now() where id = $1", [last[0].id]);
  await rebuildState(last[0].item_id, last[0].skill);
  const item = await query<Item>(`select ${ITEM_COLS} from items i where i.id = $1`, [last[0].item_id]);
  return { undone: item[0] };
}
export const triageUndo = () => undoLast("triage");

// ---------- review sessions ----------

type ReviewItem = Item & { status: string; skill: "listen" | "speak" };
export const LESSON_SIZES = [10, 20, 30] as const;

// One lesson: a fixed list of at most `size` words, in the chosen direction(s) and focus.
// Words that are due come first, most overdue first. Any room left goes to new words, at most half
// the lesson: Japanese to English takes words he marked New; English to Japanese takes words he
// knows or half-knows by ear but has never had to say. Mixing both ways, new words alternate between
// the directions, and a word comes up at most once per lesson so one direction cannot give the other away.
export async function reviewNext(size = 20, direction?: ReviewDirection, focus?: ReviewFocus) {
  const settings = await getSettings();
  const dir = direction ?? settings.review_direction;
  const foc = focus ?? settings.review_focus;
  if (!(dir in DIRECTION_SKILLS)) throw new InputError("direction must be ja_en, en_ja or mix");
  if (!(foc in FOCUS_SQL)) throw new InputError("focus must be all, verbs or other");
  const n = Math.min(Math.max(Math.floor(size) || 20, 1), 50);
  const skills = DIRECTION_SKILLS[dir];
  const where = FOCUS_SQL[foc];
  const due = await query<ReviewItem>(
    `select ${ITEM_COLS}, s.status, s.skill from skill_states s join items i on i.id = s.item_id
     where s.skill = any($1) and s.due_at is not null and s.due_at <= now() and ${where}
     order by s.due_at limit $2`, [skills, n * skills.length]);
  const [counts] = await query<{ due: number; next_due_at: string | null }>(
    `select count(*) filter (where s.due_at is not null and s.due_at <= now())::int as due,
       min(s.due_at) filter (where s.due_at > now()) as next_due_at
     from skill_states s join items i on i.id = s.item_id where s.skill = any($1) and ${where}`, [skills]);
  const seen = new Set<string>();
  const once = (it: ReviewItem) => !seen.has(it.id) && !!seen.add(it.id);
  const items = due.filter(once).slice(0, n);
  const room = Math.min(n - items.length, Math.ceil(n / 2));
  if (room > 0) {
    const fresh = await Promise.all(skills.map((skill) => skill === "listen"
      ? query<ReviewItem>(
        `select ${ITEM_COLS}, s.status, s.skill from skill_states s join items i on i.id = s.item_id
         where s.skill = 'listen' and s.status = 'new' and s.due_at is null and ${where}
         order by i.frequency_rank nulls last limit $1`, [n])
      : query<ReviewItem>(
        `select ${ITEM_COLS}, 'new' as status, 'speak' as skill from items i
         where exists (select 1 from skill_states l where l.item_id = i.id and l.skill = 'listen'
                         and l.status in ('known', 'half_known'))
           and not exists (select 1 from skill_states s where s.item_id = i.id and s.skill = 'speak')
           and ${where}
         order by i.frequency_rank nulls last, i.id limit $1`, [n])));
    // Take turns between the directions.
    const added: ReviewItem[] = [];
    for (let k = 0; k < n && added.length < room; k++) {
      for (const list of fresh) if (list[k] && added.length < room && once(list[k])) added.push(list[k]);
    }
    items.push(...added);
  }
  return { items, counts, settings, direction: dir, focus: foc, size: n };
}

// ---------- progress ----------

type ProgressEvent = GradedEvent & { item_id: string; skill: string };
const LEARNING_SKILLS = ["listen", "speak"] as const;

// How things stood at each of the given moments, and what has changed between each moment and now.
// The screen chooses the moments (start of today in his time zone, 7 and 30 days ago, week ends),
// so no time-zone logic is needed here. Everything is worked out from the answer log by replaying it,
// exactly as the current state is, so history counts from the very first answer.
export async function progressAt(moments: Date[]) {
  if (moments.length > 20) throw new InputError("at most 20 moments");
  if (moments.some((m) => Number.isNaN(m.getTime()))) throw new InputError("moments must be dates");
  const events = await query<ProgressEvent>(
    `select item_id, skill, rating, client, created_at from review_events
     where kind = 'graded' and voided_at is null and rating is not null and skill = any($1)
     order by id`, [LEARNING_SKILLS]);
  const byKey = new Map<string, ProgressEvent[]>();
  for (const e of events) {
    const k = `${e.skill}|${e.item_id}`;
    const list = byKey.get(k);
    if (list) list.push(e); else byKey.set(k, [e]);
  }
  const statusAt = (list: ProgressEvent[], at: Date | null) => {
    const upTo = at ? list.filter((e) => new Date(e.created_at) <= at) : list;
    return upTo.length ? replay(upTo).status : null; // null: not in his record yet for this skill
  };
  type Counts = { known: number; half_known: number; new: number };
  const empty = (): Record<string, Counts> => ({ listen: { known: 0, half_known: 0, new: 0 }, speak: { known: 0, half_known: 0, new: 0 } });
  const moves = () => ({ became_known: 0, became_half_known: 0, slipped: 0, started: 0 });
  const now = empty();
  const at = moments.map(() => ({ counts: empty(), changes: { listen: moves(), speak: moves() } as Record<string, ReturnType<typeof moves>> }));
  for (const list of byKey.values()) {
    const skill = list[0].skill;
    const current = statusAt(list, null);
    if (current) now[skill][current as keyof Counts]++;
    moments.forEach((m, i) => {
      const before = statusAt(list, m);
      if (before) at[i].counts[skill][before as keyof Counts]++;
      if (before === current) return;
      const c = at[i].changes[skill];
      if (before === null) c.started++;
      // Learning counts only when he practised the word in this period. A word sorted as Know in
      // triage is new to his record, not something he has just learned.
      const practised = list.some((e) => e.client !== "triage" && new Date(e.created_at) > m);
      if (!practised) return;
      if (current === "known") c.became_known++;
      else if (current === "half_known" && before !== "known") c.became_half_known++;
      if (before === "known" && current !== "known") c.slipped++;
    });
  }
  // Everything recorded since each moment: triage verdicts (sorting), and practice answers given in the
  // app's Review screen or through an AI assistant such as Claude.
  const answered = moments.map((m) => {
    const since = events.filter((e) => new Date(e.created_at) > m);
    const practice = since.filter((e) => e.client !== "triage");
    return {
      triaged: since.length - practice.length,
      answers: practice.length,
      in_app: practice.filter((e) => e.client === "review").length,
      with_assistant: practice.filter((e) => e.client !== "review").length,
      got_it: practice.filter((e) => e.rating === "good" || e.rating === "easy").length,
    };
  });
  const [{ untriaged }] = await query<{ untriaged: number }>(
    `select count(*)::int as untriaged from items i
     where not exists (select 1 from skill_states s where s.item_id = i.id)`);
  return {
    now: { counts: now, not_yet_triaged: untriaged },
    moments: moments.map((m, i) => ({ at: m.toISOString(), ...at[i], ...answered[i] })),
  };
}
